# V4 · Baja administrativa local de clientes y ventas

Base revisada `60acf31b`. El proveedor es privado del laboratorio de datos ficticios. No hay montaje web, registro de operaciones, activación, cambio de reglas ni conexión con la interfaz de Clientes.

## Contrato de integración local

El anfitrión abre `cotizador/local-admin-delete-sqlite-v4.js` mediante `open({directory, authority, seed})`. Debe suministrar un directorio temporal privado y una función síncrona de autoridad local vigente. En el primer arranque, `seed.kind` debe ser `v4-fictional` y `seed.originals` debe contener exactamente los mapas enumerados en `roots`, inclusive los vacíos. Las credenciales se representan únicamente por manifiestos sintéticos de propiedad, exclusividad, revisión y cantidad. Para reabrir se omite la semilla. Cada conexión se cierra con `close()`.

La autoridad se toma del anfitrión. Incluye uid, role admin, impersonating false, permissionRevision y los permisos canDeleteClient, canDeleteSale y canDeleteOT según los documentos afectados. El permiso de inspección integral requiere las tres acciones.

1. `prepare(target, {reverseSales})` revisa el corte completo y registra una propuesta privada. La vista previa sólo contiene el identificador, la huella, el alcance, los recuentos y el efecto de stock. El anfitrión debe pedir confirmación explícita de ese alcance antes de llamar a `confirm({id, reviewHash})`. No hay un parche de entrada.
2. `resolve(id)` distingue prepared, stale, committed y restored. Al perder la respuesta se consulta ese mismo identificador. Una nueva confirmación devuelve el comprobante existente si ya se ejecutó. Un cambio de corte exige revisión nueva.
3. `restore({id, receiptHash})` crea un corte de recuperación a partir del respaldo verificado sólo si sigue vigente el resultado exacto. Se conserva el historial de la baja y de la restauración. Repetir cualquiera de las dos acciones conserva la restauración.
4. `inspect()` es de uso interno del laboratorio. En `views.groups` la ficha principal permanece identificable aunque su lista de domicilios esté vacía. En `views.images` se conservan cuentas, saldos en centavos, páginas comerciales, historial, pertenencia de cobros y relaciones. Las OT archivadas quedan en los originales y salen de las vistas activas. El stock se puede cotejar en `views.stock`.

## Alcance y conservación

| Solicitud | Efecto |
| --- | --- |
| scope domicilio, groupKey y clientKey de la principal | Retira la dirección y su sede, conserva la ficha principal y marca sinDomicilio. No promueve otra sede. |
| scope domicilio, groupKey y clientKey de una secundaria | Retira esa ficha, sede, entrada de índice y pertenencia al grupo. |
| scope grupo y groupKey | Incluye las sedes y la ficha principal aunque ya no tenga domicilio. |
| scope venta y saleKey | Conserva cliente y presupuesto de origen. Revisa venta, OT, agenda y pagos por vínculo técnico. |

La baja administrativa conserva las OT con sus datos físicos y marca eliminado. Sólo una solicitud separada y explícita en `reverseSales` permite aplicar el plan de reversión de entrega no realizada de la venta indicada. El plan verifica remitos, historial y asignaciones. Una transferencia parcial repone su efecto neto. Se rechazan destinos de escritura repetidos. Un presupuesto de la cascada de clientes requiere propietario técnico exclusivo. Los pagos que comparten un archivo mantienen el archivo mientras exista otra referencia. Una cabecera monetaria agrupada requiere todas sus imputaciones, correspondencia inversa y coincidencia del importe. Se rechazan los casos ambiguos, las dependencias financieras incompatibles y las conciliaciones fiscales compartidas.

## Persistencia y límites

Los cortes y comprobantes se insertan en una misma transacción SQLite. La bóveda independiente se confirma primero, se relee y se coteja con la revisión y el original. La transacción vuelve a comparar autoridad, huella del corte completo, propuesta y respaldo. Un corte interrumpido antes de la publicación puede dejar un respaldo sin baja. La recuperación lo verifica y reutiliza. Las pruebas controlan los puntos de interrupción locales mediante el parámetro opcional `checkpoint`.

La bóveda local comparte equipo con el archivo principal. No acredita custodia externa, tolerancia a pérdida del disco, protección frente a un administrador del sistema ni recuperación en Firebase. El cálculo reconstruye las proyecciones del corte ficticio completo y conserva versiones integrales. No hay medición de costos o tiempos productivos. Siguen pendientes autoridad, cobertura de terminales y proyecciones reales, archivos externos, integración de lectores y prueba de restauración del proveedor de destino. Los datos y versiones SQLite no se incorporan al repositorio.

## Evidencia reproducible

Con Node 24.17.0, ejecutar `node --test test/local-admin-delete-v4.test.cjs` desde la raíz. Se ejercitan los tres alcances de cliente, la baja independiente de venta, permisos, documentos y saldos compartidos, restauración, stock neto y reintento. Los procesos hijos terminan deliberadamente durante el respaldo, la preparación, la puesta en transacción, la generación del comprobante, la confirmación y la restauración. No se inyectan demoras.

Selección complementaria del 17/12 con 378 pruebas en total, incluidas las del proveedor.

```text
test/local-admin-delete-v4.test.cjs
test/client-delete-preview-service-v4.test.cjs
test/client-delete-ui-bridge.test.cjs
test/client-scope-plan-v4.test.cjs
test/client-scope-sqlite-v4.test.cjs
test/legacy-client-delete-bridge-v4.test.cjs
test/legacy-client-delete-drift-v4.test.cjs
test/legacy-client-delete-plan-v4.test.cjs
test/legacy-client-delete-restart-v4.test.cjs
test/legacy-client-delete-service-v4.test.cjs
test/legacy-client-delete-sqlite-v4.test.cjs
test/sale-delete-multiple-undo.test.cjs
test/sale-delete-partial-chain.test.cjs
test/sale-delete-phase-original.test.cjs
test/sale-delete-sealed-net.test.cjs
test/sale-delete-stock-clean-producer.test.cjs
test/sale-delete-target-financial.test.cjs
test/v4-client-cascade-acceptance.test.cjs
```
