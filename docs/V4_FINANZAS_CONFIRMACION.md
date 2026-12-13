# Finanzas v4: confirmación única

Base revisada: `99bbfdab`, `codex/v4`. Paquete aislado; no activa pantallas ni sustituye permisos, servidor o datos existentes.

## Contrato implementado

Cargar `labor-writes.js`, `labor-write-recovery.js`, `financial-commands.js`, `bonus-payment-model.v1.js` y `bonus-payment.v1.js` antes de `v4/financial-confirmation.js`. Componer una vez después de la sesión:

```js
const confirmations=SVV4FinancialConfirmation.create({root:window});
await confirmations.confirm({
  operation:'cobranzas.registrar',
  intentKey:'formulario-cobro-123',
  input:{opciones:opcionesCanonicas}
});
```

`intentKey` identifica una intención del formulario, no un pago por su importe ni el ID de servidor. Dos cobros legítimos por igual monto conservan grupos y claves diferentes. Dos clics, dos wrappers de la misma raíz y reentradas sincrónicas comparten la misma promesa; cambiar el contenido de la misma intención se rechaza. El contenido se copia antes del envío. Confirmaciones exitosas quedan recordadas en la sesión para impedir que otro clic vuelva a invocar el comando. La capacidad es acotada (2048 intenciones por defecto, máximo 8192), sin desalojar pendientes para hacer lugar.

No genera IDs financieros, transportes, saldos, cálculos monetarios, recibos ni otro historial. Reutiliza la serialización canónica de `SVLaborWrites`, comandos de `SVFinancialCommands`/`SVBonusPayments` y almacenamiento técnico existente de `SVLaborWriteRecovery`. No instala wrappers SDK. `check(id)` y `state()` delegan al mismo recuperador; no implementan un segundo resolvedor. Tras recarga, primero se resuelve el pendiente persistido por ese recuperador. El módulo no sostiene que WebStorage sea una exclusión multiventana.

Operaciones implementadas como enlaces a los puertos existentes:

| ID para registro central | Input cerrado | Delegación |
| --- | --- | --- |
| cobranzas.registrar | opciones | FinancialCommands.register |
| cobranzas.anular | pagoKey, ventaKey, options? | FinancialCommands.annul |
| gastos.crear-administrativo | datos, foto?, projection? | FinancialCommands.createExpense |
| gastos.editar-administrativo | key, vista, datos, foto? | FinancialCommands.editExpense |
| gastos.pagar | cargas, medio, comprobante?, loteKey? | BonusPayments.pay con modo expense |
| gastos.reembolsar | cargas, medio, comprobante?, loteKey? | BonusPayments.pay con modo reimbursement |
| gastos.corregir-pago | gasto, pago, token, cambios, accion, motivo | BonusPayments.adjust |
| empleados.pagar-bonificacion | cargas, medio, comprobante?, loteKey? | BonusPayments.pay modo bonificación |

Estos IDs son aportes para `js/core/v4/operation-registry.js`, cuya propiedad es Arquitectura. El módulo contiene enlaces de funciones, no mantiene otro catálogo de operaciones ni autoridad. Que el ID tenga prefijo empleados no agrega acceso a cuentas privadas: pagar bonificaciones conserva la autorización canónica de Gastos.

Un puerto ausente, deshabilitado o que devuelve null/false no confirma. Se cotejan UID, instancia Auth, DB, rol, revisión de permisos, época de sesión y ausencia de impersonación antes del envío; los servicios siguen reautorizando cada operación. La identidad visual no concede permisos. Datos no finitos, desconocidos o circulares se rechazan. Después de un rechazo no se reenvía automáticamente la intención. Una nueva intención requiere revisión explícita del formulario y que el recuperador existente permita continuar.

## Autoridad y duplicados durables

La exclusión de clics es local. La garantía durable sigue en `payment-commands.js`/`bonus-payment.js`/`admin-expense-*.js` y `labor-guard.js`: mismo ID/digest/actor recupera recibo, un ID con otro contenido se rechaza, el grupo y las claves no pueden existir previamente, se verifican saldo, versiones y permisos y se proyecta el conjunto bajo el mismo commit. No se declara que leer y luego actualizar sea CAS. Los montos y la clasificación/anulación son los del modelo canónico; no se reinterpretan de nuevo en este módulo.

ACK perdido: conservar `uid/id/digest` mediante el recuperador actual, consultar `/laboral/operacion` y rehidratar únicamente con el mismo comando. Ese segundo POST es replay idempotente verificado en servidor, no otra imputación. Ni un timeout ni cerrar la pantalla prueban rechazo. El backend ficticio de pruebas ejecuta command/Guard genuinos; no prueba permisos Firebase desplegados.

## Mapa del resto del frente

| Operación / módulo | Lector vigente | Escritor vigente y dependencias | Transporte / alcance v4 |
| --- | --- | --- | --- |
| Caja: apertura, arqueo/cierre y movimiento | app: fbCargarCaja, saldo actual por día/usuario | app: _registrarMovimientoCajaAtomico; transacción de día; contexto y saldo capturado | firebase; aún sin enlace nuevo en este módulo; no inventar otro libro de caja |
| Cobranzas y anulaciones | sale-payment-read-server, payment-snapshot, payment-membership-index; lecturas autorizadas | payment-commands; Money, sales-read-model, Guard, índices y proyecciones | server; enlace común implementado y probado con modelo real |
| Gastos administrativos | RecordLists.detail; admin-expense-create/edit leen originales e índice de duplicados | admin-expense-create/edit, expense-categories-model, expense-clothing-link, RecordList y Guard | server; enlace común implementado; conservar validación de empleado/vínculos/foto |
| Pago, reembolso, corrección de gasto | bonus-payment-model.revisionData, detalle puntual autorizado | bonus-payment / expense-payment-adjustment; cuenta exacta vinculada, comprobante, pago parcial, importe/remanente, Guard | server; enlaces comunes implementados; no sobrescribir pagos anteriores |
| Cuenta corriente de clientes | client-account-reader / cuentacorriente; client-account-scope/statement/documents | proyecciones canónicas desde ventas/pagos; no writer de saldo independiente | mixed; conservar lector reducido y no añadir saldo editable |
| Cuenta de empleado y anticipos | ctaemp por alcance permitido; personal-hours-reader para vista propia | _registrarHaberesAtomico, compensación y labor-advance-discount dentro del lote; LaborWrites.atomic + Guard | mixed; falta extracción de caller v4, no expuesto como pago libre |
| Haberes | payroll-source-snapshot y originales de empleado/cargo/mes/cuenta | _registrarHaberesAtomico, LaborWrites.atomic, validadores Guard; identidad empleado+mes | mixed; no nuevo puerto en esta entrega; no volver a generar mes ya registrado |
| Aguinaldo | payroll.js calculateSources, payroll-source-snapshot, modelo legacy SAC | payroll.js saveSources con purpose employee-sac-batch; labor-sac-batch + Guard | mixed; mantener lote y compensaciones originales; falta caller v4 |
| Bonificaciones | bonus-payment-model, detalle gasto y movimiento exacto | bonus-payment + Guard; preservar cantidad, valor, destinatarios y pagos históricos | server para pagar (enlace implementado); alta/asignación aún en caller existente |
| Comisiones: generación | commission-detail-projection, commission-collection-proof, digest de venta y cobro | commission-generation, commission-event, generation-model, write-proof; control existente de generación | server/external; conservar job/evento y autorización; no exponer systemGenerate al navegador |
| Comisiones: redistribución/participantes | venta y snapshot de comisión original | commission-operations, commission-assignment-event, sale-commission-assignment, labor-commission-participant | server/mixed; conservar exclusiones y límites; falta caller común v4 |
| Tesorería / contabilidad informativa | finance-details y proyecciones de cobros/gastos/cuentas | sin nuevo escritor de totales; usa los documentos fuente | mixed; adaptar lectura, no duplicar datos ni recalcular comisión histórica |
| Solicitud personal de gasto/horas | personal-expenses / personal-hours-reader y perfil propio | labor-submissions, personal-expenses; propiedad real y aprobación vigente | server; preservar proyección reducida y no ampliar lectura de nómina |

## Excepciones que conservan servidor

- Operaciones financieras coordinadas multirregistro mientras no exista equivalencia completa de autoridad, cálculo, proyecciones y commit condicional en Firebase directo. Esta entrega no propone nuevas reglas ni grants.
- Generación automática, reintentos y eventos de comisiones: identidad de servicio, origen de evento y acceso reducido no se reemplazan por una bandera cliente.
- Finanzas privadas (`private-finance.js`, `private-finance-storage.js`): UID propietario configurado, revalidación Auth, documentos privados y URLs/acceso de Storage. El propietario no se toma del formulario; no se publica el espacio ni una clave.
- Integraciones fiscales/facturación y correo/Storage o proveedores externos que requieran credenciales: fuera del reemplazo; no trasladar secretos al navegador.
- Lectores propios/reducidos de Personal, cuentas/documentos y permisos de corrección: mantenerlos donde el usuario no puede leer originales completos.

## Evidencia y pendientes

10 casos nuevos del coordinador y 180 existentes de FinancialCommands, PaymentCommands, BonusPaymentCommand y AdminExpenseCreate: 190/190, cero omitidos/cancelados. Los nuevos cubren doble clic/doble host, intención alterada, ACK perdido, recarga, anulación, revocación de servidor/sesión, puerto ausente y dos cobros iguales legítimos. Los casos de enlaces Gastos/Bonus dependen de sus puertos canónicos; los 180 existentes acreditan sus modelos, no todas sus pantallas a través del wrapper nuevo.

Pendiente componer UI v4 y registro central, pruebas visuales, transporte/autorización reales y prueba integral de todos los enlaces. No hay publicación, migración, cambio de índice de permisos, movimientos reales ni modificación de monolito/index/SW en este paquete. El conjunto de 190 casos no equivale a puerta general de v4 ni a implementación completa del resto de operaciones del mapa.
