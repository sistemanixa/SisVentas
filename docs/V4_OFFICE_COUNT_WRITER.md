# Conteo de oficina v4: productor preparado

Depende del lector e9a6cb97 ya integrado. No activa un endpoint ni cambia permisos, reglas, datos o producción.

El modelo real de servidor y su espejo browser conservan la operación de conteo existente. Cuando un original limpio cambia General, incrementan `stockFlowRevision` exactamente una vez. `_svReadRevision` sigue siendo otra revisión, añadida por el proyector operativo. Repetir el mismo ID conserva el ajuste y no vuelve a incrementar. No-op, revisión inválida o overflow se rechazan. Un conteo explícito de registro ausente inicia revisión 1, con cantidad anterior null/desconocida, sin inventar un ingreso anterior cero.

El servicio real conserva originales puntuales, expectedHash, comprobación fresca del producto/inventario antes de commit, Policy.issue, actualización única de fuente+resumen y recibo Guard. El DTO confirmado usa el lector v4 e incluye la revisión física final. Un registro legacy o incompleto no puede usarse como nuevo conteo v4; se conserva sin modificar y se pide revisión/conversión. Las funciones puras antiguas sin revisión física conservan sus casos históricos, pero ese camino no está admitido por save v4.

## Puente de Guard obligatorio para el servicio

En la base, Office.save emite `financialAction:'stock.ajustar'`, pero `validateFinancialContext` no la reconocía. Un positivo con Guard real fallaba 403 aun después de corregir el modelo. El delta adjunto reconoce sólo operation `office-stock-adjustment` y exige el plan genuino de `OfficeStockPolicy.token` (WeakMap, mismo actor/lease/op/fence), reutiliza `office-stock.context(profile,cfg)` con exactamente sus permisos existentes, comprueba revisión/digest actual y valida el patch limitado mediante la Policy existente. Un actor sin plan emitido no adquiere un writer genérico. No se modifican casillas, valores de permisos, claims nuevos o Rules.

## Evidencia y límites

21/21 Node: 9 nuevos de modelo/servidor real + 12 históricos. Positivo G7→8, enCompra3 intacto, físico4→5, lógico2→3; costos y ajustes anteriores idénticos. Un commit para fuente+resumen+recibo. Replay real de save confirma el mismo recibo con una sola escritura. Legado/cambio de saldo/permisos bloquean; actor sin plan emitido bloquea.

Medición local RAM con Guard canónico: 24 lecturas para save y un commit, unos pocos milisegundos después de cargar módulos; la cifra exacta está en el diagnóstico TAP. No representa latencia Firebase ni producción.

La prueba no acredita CAS contra un writer directo que escriba después de la última lectura. La equivalencia final de Rules/lease/condición de revisión y la revisión del puente Guard siguen pendientes antes de activar. No se generaron ni probaron reglas de seguridad, no hubo Java/Chrome ni cambios remotos.

| Operación | Lector | Escritor | Dependencias |
| --- | --- | --- | --- |
| Conteo físico | resolve original + producto, expectedHash y relectura final | OfficeStockModel.plan + Policy + Guard | lector v4 compartido, OperationalProjections, recibo existente |
| Replay/ACK | recibo Guard del mismo ID/digest | ninguna segunda aplicación | autorización vigente y mecanismo de recuperación existente |

Load order browser: CommercialMoney → lector office-stock-read-model → OfficeStockAdjustment. No se copia ningún ledger de custodia ni se recalculan consumos, comisiones o costos.
