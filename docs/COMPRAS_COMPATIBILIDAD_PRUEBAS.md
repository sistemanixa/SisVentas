# Compatibilidad de las pruebas de Compras con el resto del circuito

Candidata de análisis, 04/12/2026. Revisión estática en `compras-costos-firebase-20261204`; sin ejecutar pruebas, Chrome, Java ni operaciones reales. Este documento no acredita compatibilidad productiva ni autoriza activar funcionalidades.

## Hallazgo

`test/helpers/commercial-partial-chain.cjs::receivePurchase` aún extrae `transactionInventory`, `syncSalePurchaseCosts` y `finishReceipt` del módulo activo. Su transporte espera el protocolo anterior: un SDK patch de inventario/resumen y llamadas a `/laboral/escritura` para orden/costos. El candidato actual de Compras usa solicitud y aprobación, un patch SDK conjunto y proyección posterior. Sustituir sólo el nombre de una función no migra el arnés.

La incompatibilidad es explícita en `cotizador/labor-guard.js`: `purchaseCommercialWrites` exige sus proyectores y rechaza `clientHistory`, `saleFinancialDependencies` y los proyectores adicionales de Dashboard. `purchase-commercial-projections` mantiene únicamente Graph, Pages y Accounts. Quitar ese rechazo o dejar índices anteriores sin mantener produciría un verde falso.

`createCoordinatedBackend` sí prepara History. Su Guard habilita Financial, pero los seeds revisados no llaman `sale-financial-dependencies-model.prepare`; una bandera habilitada no demuestra que exista cobertura financiera instalada. `commercial-backend-crossflow.cjs`, además, ya retira History/Financial y usa otro Guard sin ellos: sus pruebas actuales no prueban mantenimiento de esos índices.

La clausura RAW259 efectiva mantiene esas funcionalidades en `false`; la nativa de esa composición puede seguir siendo válida sin esos índices. Eso no extiende la aceptación a un runtime con History/Financial instalados.

## Consumidores encontrados

| Archivo de prueba | Variantes declaradas | Uso de la recepción |
| --- | ---: | --- |
| `commercial-partial-delivery-chain.integration.cjs` | 3 | Recepción previa por el helper; después entrega, instalación, corrección, devolución, ACK y legado sin `estadoInst`. |
| `commercial-uninstalled-return-chain.integration.cjs` | 2 | Recepción previa; devolución sin instalar ni inventar consumo. |
| `commercial-complete-operational-chain.integration.cjs` | 4 | Tres variantes duplican el runner anterior dentro del archivo; una usa la fixture pública del helper. |
| `ot-public-delivery-actions-native.integration.cjs` | 3 | Recepción previa; acciones públicas y veto al técnico. |
| `ot-closed-delivery-eligibility-native.integration.cjs` | 2 | Recepción previa; acciones permitidas en una OT completada. |
| `qa-current-receipt-to-install.integration.cjs` | 2 | `browserPurchase:true`: omite `receivePurchase` y ejecuta la recepción anterior desde el navegador. |
| `commercial-backend-crossflow.test.cjs` | 3 | Dos variantes reciben mediante `commercial-backend-crossflow.cjs`, que extrae `receivePurchase` por prefijo de fuente; la tercera sólo comprueba cobros iguales/replay. |

Total: siete archivos de prueba, 19 variantes. Trece variantes invocan `receivePurchase` (once preparaciones de navegador y dos recorridos Node). Tres usan una copia independiente del runner; dos prueban su equivalente anterior desde la UI. Dieciocho variantes dependen de alguna recepción anterior; una no recibe. Son cantidades del código declarado, no resultados ejecutados. `seedReceivedStock` sólo aparece en la definición del helper, sin consumidores encontrados; activarlo por defecto eludiría la recepción y perdería cobertura.

## Contrato que debe conservarse

Los consumidores verifican recepción 2/3, una recepción/operación de inventario, `enCompra=1`, reserva propia 2, reserva ajena intacta, costo real 34 y costo presupuestado 30, sin cambiar pagos/comisiones/gastos/cuentas/productos ni el total comercial 300. Comprueban replay sin duplicación, ausencia inicial de `estadoInst`, deuda/balance/History 26000, cantidades de entrega y consumo/devolución, y comisión canónica 67,5 pendiente de aprobación tras cobro completo.

`purchase.initial`, `purchase.commits`, `ackLost`, `finalAckLost`, `commands` y `sdkPatches` forman parte del contrato del arnés. Las aserciones que exigen un patch SDK exclusivamente de inventario y ningún `sv_*` describen el protocolo retirado: deben sustituirse por una verificación exacta de Wire/aprobación y de los nuevos nodos técnicos permitidos, conservando las comprobaciones comerciales, de privacidad, identidad y concurrencia. No corresponde simplemente quitar esas aserciones.

## Ensayo recomendado: dos fases explícitas

1. Ejecutar la recepción directa real en un estado creado desde el comienzo para el perfil candidato de Compras, sin History/Financial instalados. Usar las piezas reales de solicitud/aprobación, BusinessPlanner, Materializer, Wire y proyector, con transportes ficticios declarados. Verificar un solo efecto comercial, recibo, `pending=null`, reintentos y todos los originales. Distinguir los commits de aprobación, SDK de negocio y proyección.
2. Establecer una frontera de **preparación de prueba**, no una escritura productiva: tomar ese mismo estado ya confirmado y construir History y Financial mediante sus modelos canónicos reales. Comprobar sus coberturas y los hashes de los originales, sin cambiar originales, recibos, diarios de operaciones ni proyecciones comerciales. Adjuntar un nuevo runtime completo para las etapas OT/cobros/comisiones/borrados, con sus verificaciones existentes. Registrar expresamente que History/Financial empiezan en esta frontera.

No apagar índices de un runtime completo que ya está trabajando, no borrar configuraciones para hacer pasar el candidato, no copiar sólo `sisventas` perdiendo recibos/replay y no atribuir a la recepción mantenimiento de índices que se prepararon después. Es preferible un helper nuevo y explícito para el ensayo de dos fases; el runner Node debe exportarse directamente, evitando la extracción frágil por prefijo que usa `commercial-backend-crossflow`.

La pérdida de ACK de inventario separada ya no existe en una recepción atómica. Separar parámetros de pérdida de ACK de solicitud SDK, del patch de negocio y de observación del recibo/proyección; conservar el mismo identificador e inspeccionar el estado antes de repetir. No presentar la recuperación nueva como ejecución de un antiguo paso intermedio.

## Límite pendiente

Este ensayo permite comprobar continuidad desde una compra candidata confirmada hacia OT/finanzas, pero **no** demuestra un único runtime productivo que mantenga History/Financial durante esa compra. Para esa afirmación hace falta ampliar y validar los proyectores, coberturas, capacidades y Rules correspondientes antes de retirar el veto actual. Mantener una prueba negativa explícita de la composición no admitida y conservar separada la caracterización histórica si se necesita seguir acreditando su comportamiento anterior.
