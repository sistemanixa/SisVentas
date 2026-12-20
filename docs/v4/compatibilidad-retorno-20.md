# Interfaz V4 y servidor de referencia del 17 de diciembre

Corte local de interfaz `a7a086d9`, con cambios de retorno en `9aed7a41` y `a7a086d9`. El control distingue la revisión informada por coordinación de la copia parcial usada para pruebas. No acredita los bytes de la imagen activa.

## Decisión por operación

| Operación | Referencia anterior | Condición para la candidata |
|---|---|---|
| Volver al presupuesto original desde una conversión V3 | Reabre en estado enviado | V4 exige identificadores recíprocos y un único evento de conversión común a ambos originales. El actor que convirtió puede diferir del creador y del responsable. Si la evidencia no coincide, conservar la venta. |
| Volver desde una conversión V4 con identificador de ciclo | La capacidad originalBudget por sí sola resulta insuficiente | Exigir también conversionCycle numérico 1 en la consulta de capacidades. Recalcular estado previo y auditoría en el servidor, sin confiar en el estado enviado por la interfaz. |
| Crear presupuesto desde una venta sin presupuesto de origen | Mantiene la ruta anterior | Conservar control de actividad, identidad, importes y comprobante. Una referencia de origen incompleta impide crear otro presupuesto. |
| Vista previa de baja de venta | Falta la ruta de impacto | El servidor debe resolver el plan sin escribir y comprobar la autoridad al responder. La interfaz tiene que rechazar una huella vencida y volver a verificar antes de la confirmación. |
| Operación de Compras previa al cambio | El contrato normal admite aprobación de esquema 2 | Consultar el intento anterior por identificador. La configuración remota no habilita el protocolo de ensayo de historial de pagos. |

## Cómo se contrastaron las dos partes

Se usó una exportación local del código de referencia con los archivos de prueba de V4, un almacén ficticio y el auxiliar SQLite sólo para los ensayos que lo requieren. En la misma batería de 52 casos de retorno, 30 pasaron con la referencia y 52 con el cambio conjunto de `sale-return-to-budget.js` y `commercial-models/sale-budget-transition.v1.js`. Sustituir sólo una hoja puede producir rechazos por auditoría. El error de coste medido por algunas pruebas corresponde al número de consultas, no a pérdida de datos.

Se verificaron además las condiciones de entrega de la respuesta y la compatibilidad de los eventos V3. Los 24 retornos generados con el productor V3 pasaron en ambos modelos en memoria. Esto no habilita a un cliente V3 a emitir el retorno de una conversión hecha por V4.

El parche separado de servidor integra además impacto, el adaptador HTTP y la comprobación de conversión al preparar la baja. Se revalidaron sus seis archivos de salida con hashes normalizados a LF. La coincidencia de un Dockerfile y sus archivos no demuestra que la imagen de partida contenga los originales esperados. No se construyó ni publicó una imagen.

## Antes de habilitar

1. Comprobar la imagen de partida, cada dependencia y el identificador de revisión. Evitar sustituir el index completo de la referencia por el de otra rama.
2. Probar la pareja de versiones y el período de coexistencia en ambos sentidos. Conservar la ruta de comprobantes de la revisión previa. Si una conversión nueva puede quedar a cargo de un cliente anterior, impedir el corte hasta disponer de compatibilidad o retirar ese cliente de forma controlada.
3. Acreditar control de permisos y respaldo recuperable para las bajas. Consultar el [alcance de Clientes y Ventas](f4-admision-clientes-ventas.md) y las [condiciones del historial](activacion-historial-pagos.md).
4. Ante una respuesta incierta consultar el mismo intento. Si se revierte la interfaz o el servidor, no repetir escrituras ni modificar auditorías o ciclos para hacerlos coincidir con la otra versión. Mantener los comprobantes y conciliar las operaciones abiertas.
