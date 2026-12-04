# Barrera candidata de lecturas de Compras

Módulo independiente, sin instalación ni despliegue: `cotizador/purchase-pending-read-guard.js`. No proyecta datos, no autoriza operaciones, no cambia Rules/Guard/Runtime y no certifica readiness. Diseñado para consumidores que dependan de una proyección de Compras. El delta financiero completo sigue pendiente de un contrato verificable de fuentes e imágenes.

## Uso en un lector protegido

```js
const barrier = require('./purchase-pending-read-guard').create({read: store.read});
const result = await barrier.withRead(async () => loadAuthorizedPayload());
// Enviar la respuesta sólo DESPUÉS de resolver withRead.
```

También admite `begin()` y `finish(ticket)` para separar las fases. El ticket es opaco, privado de esa instancia y de un solo uso. No serializarlo ni interpretarlo como un permiso o recibo. El lector conserva sus controles de UID/rol/reset/propiedad, contexto de sesión y sus verificaciones de generaciones/revisiones de las fuentes. No enviar headers/cuerpo ni publicar una vista nueva antes de terminar la comprobación final. No envolver como si fuera atómica una respuesta que ya comenzó a transmitirse.

Cada comprobación lee `sv_purchase_head`, `sv_purchase_pending`, `sv_purchase_head`. Un pendiente bloquea antes de descubrir registros. Si una operación se creó y proyectó durante la consulta, el cambio de head invalida el resultado aunque pending vuelva a null. Seis consultas de metadatos por lectura completa sin caché; cero timers, sondeos, reintentos, escrituras o lectura de cuerpos comerciales en este módulo. Los permisos y comprobantes de frescura existentes siguen siendo necesarios: un escritor anterior al contrato de head no se detecta por esta barrera.

## Uso al iniciar una escritura coordinada dependiente

```js
await runtime.guard.run(actor, async scope => {
  await barrier.protect(scope); // antes de descubrir vínculos o preparar cambios
  return existingAuthorizedWork(scope);
});
```

`protect` registra una comprobación final con `readFresh` y `assertActive` del contexto de beforeCommit. No reutiliza `scope.get` cacheado ni `scope.assertActive` de la fase working al confirmar. El ticket de ese scope permanece en un closure privado. El Guard real se comprobó tanto en confirmación normal como en aborto por cambio de head.

No instalarlo globalmente dentro de Guard, ni en el proyector que debe consumir su propio pendiente: se bloquearía a sí mismo. Integrarlo sólo en consumidores que necesiten los índices derivados vigentes, antes del discovery y antes de confirmar/devolver datos. No permite que un cliente marque índices como listos ni emita hashes privados.

## Alcance conservador y errores

La forma actual de pending sólo guarda booleanos, sin manifiesto de dominios afectados. Por eso esta primera barrera es global y conservadora; puede bloquear una lectura dependiente por una edición de lista que finalmente sólo afecta Graph. No afirmar selección de pendientes por venta/cuenta/dominio. Una versión selectiva requiere metadatos validados por Rules, no una declaración libre del navegador ni inferencias de catálogo.

- `SV_PURCHASE_PENDING` (409): hay trabajo pendiente, conservar la vista verificada y vetar acciones que requieran actualidad.
- `SV_PURCHASE_READ_CHANGED` (409): descartar la nueva respuesta parcial o mezclada; una consulta concreta podrá reintentarse por el flujo existente.
- `SV_PURCHASE_PENDING_REVIEW` (409): forma de metadatos desconocida, no asumir cola vacía.
- `SV_PURCHASE_PENDING_UNAVAILABLE` (503): error de lectura, sin mensajes o datos del proveedor.
- `SV_PURCHASE_READ_TICKET` (409): ticket fabricado, ajeno, usado o inválido.

No vaciar las listas ni convertir estos errores en `ready:true`. El módulo no implementa UI ni debe cargarse en navegador: pending global no está concedido al SDK; utiliza el lector protegido de metadatos del servidor.

## Evidencia

14 pruebas propias y 18 existentes de Guard/Store: 32 PASS, 0 omitidas/fallos. Incluyen carreras con pendiente nuevo y ya resuelto, errores sanitizados, ticket ajeno/reusado, ausencia legacy, sin I/O en reposo y dos casos con Guard real sobre transporte ficticio. Sintaxis y diff comprobados. No es ensayo nativo de las futuras Rules de costos, prueba de imagen desplegada ni puerta general del paquete de Compras. Ningún archivo servido, infraestructura o dato real modificado.
