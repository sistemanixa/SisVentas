# Finanzas v4: conexión de las ocho acciones

Entrega R2 del paquete de confirmación. Depende de la sesión compartida de Arquitectura (`js/core/v4/session.js`, API `SVV4Session.bind(root)`); no incluye otra implementación de sesión ni otro registro de operaciones.

## Montaje explícito

Después de cargar la aplicación v4 y sus puertos `SVLaborWrites`, `SVLaborWriteRecovery`, `SVFinancialCommands` y `SVBonusPayments`:

```js
const finance=SVV4FinancialFormsHost.install(window);
```

No hay arranque al cargar el archivo. No cambia `index`, SW, monolito ni la instancia de Firebase. La composición v4 ejecuta este montaje en js/core/v4/bootstrap.js; este paquete no publica ni instala un arranque global por su cuenta.

El host conserva los métodos originales y monta fachadas de **la misma firma** en los dos puertos existentes. Los formularios actuales que llaman `register`, `annul`, `createExpense`, `editExpense`, `pay` o `adjust` pasan así por la confirmación común y después por el comando canónico original, sin otro fetch ni copia de sus cálculos. El resto de métodos se conserva.

| Acción del registro central | Entrada real conectada |
| --- | --- |
| cobranzas.registrar | FinancialCommands.register, usado por registrarCobrosCanonicos |
| cobranzas.anular | FinancialCommands.annul, usado por anulación del historial |
| gastos.crear-administrativo | FinancialCommands.createExpense, usado por _guardarGastoCompletoAtomico y gasto rápido |
| gastos.editar-administrativo | FinancialCommands.editExpense, usado por _guardarGastoCompletoAtomico |
| gastos.pagar | BonusPayments.pay modo expense, usado por _registrarPagosGastosAtomico |
| gastos.reembolsar | BonusPayments.pay modo true |
| empleados.pagar-bonificacion | BonusPayments.pay modo false |
| gastos.corregir-pago | BonusPayments.adjust, usado por _svCargaOperacion__persistirAjustePagoGasto |

Conserva `pay` sólo con los tres modos exactos anteriores; no convierte valores ambiguos a reembolso. La autorización de los pagos de bonificaciones sigue siendo Gastos, como el comando canónico.

Las aperturas existentes `abrirFormGasto`, `abrirGastoRapido`, `abrirPagoGasto`, `abrirPagoMultipleGastos`, `abrirEditarPagoGasto` se enlazan, si existen, para abrir una intención nueva. No se copia su implementación. `host.openers` informa cuáles se conectaron. Una apertura que cambie de permisos no otorga una escritura: al confirmar se consulta la sesión compartida y después el servicio conserva su autorización vigente.

Las pantallas nuevas pueden declarar explícitamente el formulario sin nombres heredados:

```js
finance.beginForm('gastos.crear-administrativo');
// ... controles y captura actuales ...
await window.SVFinancialCommands.createExpense(datos,foto,'complete');
```

Alta sin formulario se rechaza. Pago sin formulario requiere lote explícito; null no inventa un lote compartido. Cobros usan sus grupos y anulaciones su clave de pago, sin atar varios cobros de una cuenta a una sola intención. Editar conserva fuente original; reabrir un formulario abre otra intención. No se usa el importe como identidad de pago.

## Sesión y recuperación

Antes de cada confirmación se usa `capture/current/canOpen/canWrite` de `SVV4Session`. Son comprobaciones de la vista; no reemplazan permisos Firebase, servidor ni Guard. Los cambios de sesión invalidan las intenciones de los formularios, pero no borran recibos ni pendientes persistidos. `check(id)` y `state()` conservan el recuperador canónico con la sesión vigente.

`finance.retire()` bloquea nuevos callbacks de esta vista. **No** llama `dispose` o `invalidate` de la sesión compartida y no restaura escritores directos. Montar otra vez devuelve el mismo host, sin envolver los comandos por segunda vez. Si un comando ya fue confirmado y la vista se retiró, el resultado conserva la marca de confirmación y solicita reabrir; no simula rechazo financiero.

## Corrección de pagos y actualización de la vista

El coordinador R2 preserva la referencia `gasto` del caller para `BonusPayments.adjust`, porque ese método canónico aplica su `update` confirmado sobre esa referencia e invalida sus cachés. Se comprueba que el original aún coincida con el snapshot capturado antes de invocarlo. No se duplica el código de proyección ni se introduce una segunda actualización del gasto. Campos de objeto `undefined` se omiten en la firma como el JSON canónico; no se convierten cantidades desconocidas a cero.

## Evidencia y límites

242 casos aprobados, cero fallos/cancelados/omitidos: 10 del coordinador, 9 del host con sus ocho acciones y 223 existentes de comandos/modelos/clientes financieros. Los casos nuevos atraviesan funciones reales extraídas de la aplicación, cliente canónico, servicios financieros, Guard y almacén ficticio. Cubren alta/edición, registrar/anular cobro, pago, reembolso, bonificación, corrección/auditoría y referencia del caller, doble clic, formulario alterado, permisos/sesión, retire sin disponer sesión y ACK perdido sin duplicación.

No equivale a Chrome ni a autoridad desplegada en Firebase. Falta montar el host en la composición final de `app.v4.0.0.js`, validación visual de las pantallas y puerta general completa de v4. Caja, nómina y comisiones fuera de estos ocho enlaces conservan el alcance y pendientes del mapa anterior. No hubo cambios centrales, de permisos, secretos, datos, infraestructura ni producción.
