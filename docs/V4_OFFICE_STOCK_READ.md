# Lector de Stock de oficina v4

Entrega de lectura sobre `99bbfdab`; no monta UI, no activa producción ni cambia autorización, permisos, reglas o datos.

## Contrato

`cotizador/office-stock.js` conserva `create(...).list/detail/history/save`. Listado y detalle usan `office-stock-read-model.js`, con cuerpo idéntico en `js/core/v4/office-stock-read-model.js` para navegador. UMD: `SVV4OfficeStockReadModel.project(original)`.

Un original limpio devuelve:

```json
{
  "inventory": {"general":17,"enCompra":4,"stockFlowRevision":3,"revision":9},
  "inventoryState":"ready",
  "available":17,
  "legacyFields":[],
  "reason":null
}
```

`revision` es `_svReadRevision` operacional; **no** sustituye `stockFlowRevision`. `enCompra` se incluye sólo si existe; no se crea un cero. Tampoco se agrega `reservado:null`. General cero explícito es conocido. No se convierte strings ni se redondea precisión almacenada para acreditar disponibilidad.

Sin original válido, con cantidad/revisión desconocida o espejo discordante: `inventory:null`, `inventoryState:'pending'`, `available:null`, `review:true` en la fila. Pendiente no significa cero.

Si el original conserva cualquiera de los ocho campos del contrato legacy (`reservado`, `consumido`, `asignaciones`, `rendicionesOT`, `confirmacionesOT`, `regularizacionesOT`, `cancelacionesOT`, `correccionesOT`), incluso cero/vacío, queda `inventoryState:'legacy'`, `available:null`, `review:true`. Se conservan en el DTO los escalares originales (general, enCompra, revisiones y reservado/consumido cuando existen), sin modificar el registro almacenado. `legacyFields` informa los nombres detectados. No se publica el contenido de asignaciones, auditorías o custodia privada. Identificar el producto en catálogo no puede limpiar esta revisión física: el cliente debe conservar `inventoryState/legacyFields/available` al redecorar.

## Fuente y costo de lectura

La página mantiene el roster y cursor por cantidad del resumen existente, con máximo 100 candidatos y concurrencia de 12. Para afirmar ready lee el original puntual, el resumen puntual y vuelve a leer el original; ambos resúmenes deben coincidir con `Operational.summary(original)` y el original no debe haber cambiado. En compacto no consulta catálogo. Son como máximo tres lecturas puntuales por candidato limpio, además del roster y acceso; la búsqueda de producto del modo completo mantiene sus consultas exactas previas. No descarga la raíz de originales ni el catálogo completo.

El listado no es un índice nuevo ni promete un snapshot transaccional entre páginas o ausencia de filas omitidas del roster. Las cantidades/revisiones corresponden a las lecturas exitosas del original; no son una concesión de escritura ni CAS. Detalle conserva el resolvedor acotado de aliases y el expectedHash del original existente. Ambigüedad continúa siendo revisión. Permisos se comprueban otra vez antes de devolver la respuesta.

## Mapa de operación y dependencias

| Operación | Lector | Escritor | Dependencias / transporte |
| --- | --- | --- | --- |
| Listar Stock de oficina | office-stock.list: compras_resumen + originales puntuales | ninguno | OperationalReadModel, helper común, context actual; servidor |
| Consultar detalle | office-stock.detail: producto + resolve de originales | ninguno | helper común y digest de referencia; servidor |
| Historial de conteo | office-stock.history: ajustesConteo puntuales | ninguno | queryPage exacto, acceso actual; servidor, sin cambios |
| Guardar conteo existente | office-stock.save | OfficeStockModel.plan + Policy.issue + Guard | **no actualizado por este paquete**, conserva comportamiento previo y serializer privado de respuesta |

Se mantiene exactamente el acceso: perfil activo admin/administrativo, módulos stockoficina y productos, sin bloqueos; acción stock.ajustar false veta como en la política vigente. El helper no autoriza ni consulta Firebase.

## Bloqueo del escritor

El conteo vigente (`office-stock-model.js` / `office-stock-adjustment.js`) cambia General pero no avanza `stockFlowRevision`. Este paquete NO lo hace apto para escritura v4. El serializer privado de save se conserva por compatibilidad; publicar el lector no debe interpretarse como autorización para activar conteos sobre registros limpios. Hace falta otro puerto de escritura con revisión física/commit condicional genuino antes de ese corte. No se migró ni eliminó ningún campo legacy para resolverlo.

## Evidencia

11 pruebas nuevas de servidor/helper y 12 canónicas existentes de modelo de conteo: 23/23 aprobadas. Se ejercita create real, original+espejo, cambio concurrente de fuente, falta de original, legado sin fuga de ledger, detalle 17/enCompra4/revisión3, cero y precisión exacta, revocación y paridad UMD/Node. No equivale a Chrome, Rules o producción.

Se preserva aparte un intento de prueba histórica de Roles que no pudo cargar `app.v3.19.19.js` en la copia mínima; no forma parte de los 23 casos ni se reporta como aprobado. Los siete fixtures UI asignados a Frontend no se modificaron en esta entrega.
