> Actualización 10/12/2026: validación Native sobre composición efectiva284/a725 y Rules1b3 terminó exit0:6operaciones SDK+POST,9rechazos de escritura,5lecturas privadas denegadas,2reset del servicio denegados y configuración de Roles validada. Archivo de evidencia privado purchase-actions-effective-native-20261210; no es una afirmación de despliegue. Los estados de las corridas anteriores se conservan debajo como historia.

# Compras: candidato de autorización por acción

Estado: propuesta aislada, sin permisos asignados ni Rules o backend publicados por este cambio.

`purchase-action-policy.v1.js` es el modelo compartido de integración. Authority deriva `purchaseAction` del pedido efectivo; no acepta esta captura desde un DTO. ApprovalContract comprueba módulo, acción del snapshot vigente, esquema2 y propósito correspondiente. El alta manual conserva además el límite de una orden nueva y registros de inventario. Los contratos antiguos sin captura mantienen su restricción administrativa de alta manual. Exterior conserva la política anterior.

Resolver una operación requiere mismo UID, operación original exacta, acción original vigente y **mismo rol capturado**. Cambiar de rol no habilita recuperar una operación anterior, aunque el nuevo rol tenga esa acción.

El transformador offline `purchase-action-admission-rules.cjs` recibe los bytes de baseline8413 y queda desactivado por defecto: la salida conserva su serialización exacta. Activado, mantiene todo `sisventas` idéntico; la autorización actual de escritura se concentra en los recibos y aprobaciones nuevos obligatorios. Los resultados y el progreso propios pueden leerse con identidad, módulo y sesión vigentes, sin reabrir escrituras tras revocación. Los before-images privados siguen ilegibles.

Las configuraciones iniciales de los cinco roles deben estar normalizadas antes del despliegue y revalidarse en ese momento. Las escrituras de Roles quedan cerradas a nueve acciones y los dos campos anteriores `editar`/`eliminar`, booleanos; campos ajenos, valores escalares y arrays se rechazan mediante validación de hijos. Agregar un bloqueo de `ordenes`, `balancecompra` o `detalle` exige índice posterior falso; la validación existente impide índice verdadero mientras exista ese bloqueo. Esto es una invariante de configuración, no una afirmación de que estados malformados sembrados por un propietario sean válidos o admitidos.

Se usan `hasChildren`, `isBoolean`, `child`, `exists` y los métodos documentados de RuleDataSnapshot; **no** `numChildren` del SDK. Referencia: [API de seguridad de RTDB](https://firebase.google.com/docs/reference/security/database#haschildren).

## Evidencia y límites

La composición Node ejecuta Authority, Planner, Materializer y Contract reales para las nueve acciones; exige schema2, targets, ausencia de rechazo, propósito exacto, denegación al revocar acción y originales intactos. También materializa recepción para los cinco roles. El test del emisor exige schema2 y targets: un rechazo escrito como metadato no se considera aprobación positiva.

Se preservan dos resultados Native rojos privados: la primera candidata no compiló por el uso de un método no soportado, sin operaciones; la segunda compiló las Rules completas pero se detuvo antes del SDK de la primera recepción. El filtro administrativo antiguo del Contract y la representación vacía de versión ausente del Store se corrigieron después, con pruebas Node. No hubo tercera corrida Native. La versión ausente acepta exclusivamente null o cadena vacía; una versión existente exige igualdad estricta.

RulesV3 posterior: 10.480.668 bytes, margen5.092 contra10MiB, SHA256 `1b3dfe60d9eb06712b7ee4103f4c29af686a2f551df98e1719cf54099320a864`. Es candidata Node, no artefacto validado nativamente ni aplicado. Los JSON, logs y datos ficticios de emulador permanecen privados, fuera de Git. Pendientes: revisión de integración, nueva validación Native expresamente autorizada, cierre de imagen efectiva y publicación coordinada.
