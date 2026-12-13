# Puerto preparado de estado y conciliación OC

Base: f6675db5. No activa rutas, interfaz, permisos ni escrituras reales.

`SVPurchaseOrderActionsAdapter.create({readFresh,compareAndUpdate,capture,current,canExecute,operationId,now?,models?,canonical?,maxReads?})` expone `prepare`, `commit`, `resolve`.

Solicitudes cerradas:

- `prepare({kind:'order-status',orderKey,expectedRevision,status:'enviada'|'cancelada'})`.
- `prepare({kind:'order-reconcile',orderKey,expectedRevision,changes:[{index,unitCost,providerKey,provider}]})`.
- `commit(handle)` exige el handle privado de la misma instancia.
- `resolve(orderKey)` comprueba el contenido completo esperado después de un ACK perdido, sin reenviar.

El actor capturado contiene `uid`, `role`, `permissions`. La política canónica del modelo y `canExecute` deben permitir la acción; `current` debe validar la sesión vigente. Eso no sustituye autorización Firebase ni su comprobación de permisos y versiones. El host aporta esos puertos reales.

Dependencias, en orden: `purchase-order-models.v1`, `operational-read-model`, `stock-clean-commit.v1`, `purchase-canonical-projections.v1`, este módulo. El registro canónico falta => rechazo; no se reemplaza por proyecciones ficticias. No usa HTTP propio, SDK cacheado ni un transporte nuevo.

`readFresh(path)` lee originales puntuales y metadatos canónicos. Tope 512 lecturas distintas por preparación, configurable 1..2048. Cada original, resumen y cobertura leído integra las precondiciones; se releen antes de enviar. `compareAndUpdate({patch,preconditions,operationId,actor})` debe comparar todas las precondiciones y aplicar el patch atómicamente. GET seguido de update no satisface ese contrato. ACK exacto `{committed:true,operationId}`. Conflicto explícito: `SV_OC_ACTION_CONFLICT`; no se reintenta.

Se reutilizan los modelos puros originales y los proyectores Graph/SourceShape; en conciliación vinculada también Pages/Accounts y cobertura financiera/membresía. Una cobertura ausente o discordante bloquea. La cancelación reduce sólo `enCompra`. Conciliar conserva cantidades, General y `stockFlowRevision`; modifica costos explícitamente según el modelo existente, sin recotizar PVP ni recalcular comisiones. Enviar no lee ni modifica inventario.

Límites: pendiente y recuperación son RAM de la misma instancia; esta entrega NO implementa persistencia tras recarga, bloqueo multiventana ni reconciliación terminal inmutable. Si otro movimiento cambia una proyección global posterior, `resolve` puede devolver desconocido aunque el intento original haya sido aplicado; no autoriza repetirlo. Antes de conectar UI hacen falta host de sesión, persistencia, commit condicional genuino, autorización/timestamps y pruebas de integración Firebase. La prueba de carrera usa un almacén ficticio con comparación atómica explícita; la VM no prueba Chrome, Rules ni producción.
