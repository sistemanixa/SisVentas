# Revisión local de publicación V4 · 7b840e3c

**Decisión: retener la publicación integral.** Corte Git `7b840e3c007bd6b401826ef4fd2f16178713e3c0`. Revisión estática de fuentes, sin conexión al entorno. Ninguna variable efectiva, autorización remota o convivencia entre versiones queda certificada. Sin una barrera ya demostrada para un módulo bloqueado, retener toda la versión. Ocultar botones no impide escrituras SDK ni pedidos de pestañas antiguas.

## Unidades indivisibles de versión

[Inventario de 761 rutas y objetos Git](archivos-7b840e3c.csv). Las huellas son identificadores Git del contenido fuente. No usar el CSV como lista de publicación. Conservar el orden y las consultas de versión originales de HTML y SHELL. El inventario consolida por ruta física.

|Unidad|Mantener juntos|Comprobación previa|
|---|---|---|
|Cliente y offline · 404|index.html, manifest.webmanifest, js/core/version.js y version.v4.0.0.js, js/app.v4.0.0.js, CSS, modelos, vistas, recursos diferidos, personal-finance.html, sw.js y push-sw.js|391 referencias físicas locales de script/link de index incluidas en SHELL, diez exclusivas de SHELL y otras entradas. Revisar también dependencias dinámicas, origen de CDN y políticas de caché. Mantener archivos con sufijos anteriores que el HTML aún carga.|
|Servidor · 318 entradas COPY|cotizador/Dockerfile como receta aparte, index.js, package*.json, contratos, guardias, lectores, emisores, proyecciones y modelos copiados|Verificar contexto de construcción e ignorados, dependencias transitivas y que js/core/purchase-canonical-projections.v1.js coincida con scripts/build-purchase-projections.cjs. No regenerar durante el cambio.|
|Funciones · 38|Fuentes JS/CJS y manifiestos de asistente, commission-events, cost-guard, emitir-factura, product-picker-index y solicitudes-correo|Revisar cada función separadamente con sus auxiliares y exclusiones. Validar forwarder.js y receptor de comisiones juntos. Conservar acuerdos de evento y deduplicación de entregas en cola.|
|Workers del cliente|sw.js con BUILD_CACHE 516daa72…e8e4 y su SHELL. push-sw.js registrado por js/modules/push-notifications.js:105 bajo ./push/ con Firebase compat 10.12.2|No intercambiar ámbitos. addAll precede a skipWaiting. activate elimina otras cachés sisventas-v y ejecuta clients.claim. La pestaña puede conservar JavaScript viejo bajo un worker nuevo.|

El Dockerfile suma una entrada aparte de sus 318 archivos. Inventario estático de referencias declaradas, sin certificar paquetes instalados, recursos generados, URLs externas o disponibilidad offline. Para verificar desde la raíz con PowerShell:

```powershell
$revision='7b840e3c007bd6b401826ef4fd2f16178713e3c0'
$tree=@{}
git ls-tree -r $revision | ForEach-Object {
  $meta,$file=$_ -split "`t",2
  $tree[$file]=($meta -split ' ')[2]
}
$rows=Import-Csv docs/v4/archivos-7b840e3c.csv
if ($rows.Count -ne 761 -or ($rows.archivo | Sort-Object -Unique).Count -ne 761) { throw 'Inventario incompleto' }
foreach ($row in $rows) { if ($tree[$row.archivo] -cne $row.git_blob) { throw $row.archivo } }
```

## Compatibilidad y secuencia propuesta

|Cliente|Servidor y escritores|Decisión|
|---|---|---|
|Anterior|Anterior|Conservar referencia identificada y verificable. No presuponer que interpreta datos ya escritos por V4.|
|Anterior|Nuevo|Sólo tras demostrar contrato previo de lectura, consultas de comprobantes, versión, sesión y acceso. Bloquear escritura antigua sobre SKU limpio, registros indexados y auditorías conjuntas hasta acreditar mantenimiento de derivados.|
|Nuevo|Anterior|Bloquear operaciones nuevas. Capacidades ausentes o ambiguas, respuesta incompatible o timeout conservan el intento. Nunca elegir escritor anterior por error.|
|Nuevo|Nuevo|Condicional por fila de la matriz. Un mismo SHA no sustituye la admisión de las reglas y los escritores activos.|
|Pestaña anterior o desconectada|Worker o eventos nuevos|Antes de permitir editar, verificar versión, base, usuario, rol, revisión, pendientes y vigencia de proyecciones. Conciliar por ID antes de repetir una acción.|

1. Registrar versiones anteriores de HTML, archivos, workers, servidor, funciones, reglas, índices, configuración y contratos de evento. Exigir respaldo recuperable y procedimiento probado. Identificar operaciones pendientes y en vuelo. Si no se pueden aislar escritores antiguos, detener aquí.
2. En ensayo, comprobar primero lectores compatibles, consulta de comprobantes y receptores idempotentes de ambos formatos. Mantener productores nuevos cerrados y consumidores de pendientes existentes disponibles. Validar autenticación de eventos, sesión revocada y conflicto antes del compromiso.
3. Comprobar exclusión de escritores y cobertura de índices con originales, espejos, historial y finanzas en el mismo árbol. Verificar rechazo sin efectos y recuperación de acuse perdido. Nunca publicar un indicador de disponibilidad antes de completar y conciliar la proyección.
4. Preparar archivos estáticos compatibles antes del HTML y del worker. Si las rutas sin versión cambian de contenido, exigir cambio atómico de origen o ventana sin escrituras. Cambiar HTML y worker como conjunto, comprobar actualización con dos pestañas y retorno desde offline. No confiar en que el usuario recargará.
5. Sólo tras autorización independiente, admitir por operación con lectores y recuperación disponibles. Validar interfaz real y Firebase original bajo autorización específica. Ante cualquier discrepancia, cerrar nuevas altas del circuito y preservar conciliación.

## Bloqueos por operación

|Módulo|Decisión y evidencia requerida para levantarla|
|---|---|
|Materiales y cancelación|153613d7 con 5d8894cb pasó 7 casos de preparación en emulador. c58ea47a tiene 96 pruebas Node de cancelación. Mantener cancelación bloqueada hasta validar OLD de costos, vínculo e indicador booleano compras_resumen/listas_materiales/{id}/cancelacionExteriorPendiente en destino y condición de archivo. No extrapolar preparación a recepción.|
|Compras, Exterior y Paraguay|Bloquear recepción vinculada, anulación y finalización concurrente hasta demostrar autorización sobre origen, SKU, venta, comprobante e índices completos, revisión de borrador y oferta vigente. Para recepción simple exigir mismo corte y recuperación persistente. Ocultar saldos y páginas anteriores mientras falte publicación.|
|OT, oficina y recuentos|Entrega completa y compacta rechazadas en árbol integral. Exigir regularización neta, custodia, devolución y reversión con remito único, sin doble descuento. Recuentos requieren conciliación por producto y ausencia leída, nunca inferida de un fallo.|
|Clientes y sedes|Bloquear cambio conjunto de domicilio y OT. La autoridad de servicio exigida entra en conflicto con la auditoría individual. Exigir rechazo de escritura parcial y conservación de sede, auditoría y permisos.|
|Bajas, ventas, presupuestos y productos|Bloquear cascadas sin proveedor persistente, respaldo, exclusión y prueba de restauración. Para retorno y conversión exigir versión original, relaciones completas y rechazo de cobro concurrente. Catálogo requiere índice vigente y precio acordado intacto.|
|Caja, cobros, comisiones e informes|Exigir perfil y día, dos actores sobre último saldo, cierre único, evento deduplicado y conciliación mensual. No mostrar informe anterior ante proyección pendiente.|
|Fiscal, avisos y servicios externos|Retener emisión, nota de crédito, correo, push y automatismos sin homologación o autorización. Un efecto externo no se revierte al cambiar binarios.|
|Resto de administración y lecturas|Verificar permisos de formulario, retiro al cambiar sesión y aislamiento por base. La batería anterior con omisiones no habilita el corte.|

Fuentes del corte: [segunda ronda, incluidas las rectificaciones finales](segunda-ronda-17-diciembre.md), [integración por fases](integracion-17-diciembre.md), [bajas](bajas-transporte-laboratorio.md), [sesión](sesion-comun.md).

## Opciones y reversión

En cotizador/index.js las siguientes 40 variables se comparan con el literal exacto true. Ausente no satisface esa comparación. **Configuración efectiva desconocida**. Contrastar contra una lista aprobada antes de cualquier cambio. No apagar a ciegas protecciones de una instalación anterior.

`ADMIN_EXPENSE_SCOPED_ENABLED`, `CHAT_HEADERS_ENABLED`, `CLIENT_ACCOUNTS_ENABLED`, `CLIENT_ACCOUNT_STATEMENTS_ENABLED`, `CLIENT_HISTORY_READ_ENABLED`, `COMMERCIAL_OWNERSHIP_ENABLED`, `COMMERCIAL_PAGES_ENABLED`, `COMMERCIAL_SCOPED_READS_ENABLED`, `COMMISSION_EVENT_ENABLED`, `COMMISSION_GENERATION_ENABLED`, `COMMISSION_OBSERVER_ENABLED`, `DASHBOARD_BUDGETS_ENABLED`, `DASHBOARD_BUDGET_POLICY_RENEWAL_ENABLED`, `DASHBOARD_COMMERCIAL_ACTIVITY_ENABLED`, `DASHBOARD_READS_ENABLED`, `DISTRIBUTOR_DOCUMENTS_ENABLED`, `LABOR_SCOPED_ENABLED`, `LABOR_SCOPED_READ_ONLY`, `OFFICE_STOCK_ENABLED`, `OPERATIONAL_SUMMARIES_ENABLED`, `OT_DELETE_OPERATIONAL_READY`, `OT_DELETE_STOCK_READY`, `OT_INSTALLED_PRODUCT_CORRECTION_ENABLED`, `OT_LIFECYCLE_ENABLED`, `OT_OFFICE_COUNT_ENABLED`, `PAYMENT_SCOPED_ENABLED`, `PERSONAL_FINANCE_ENABLED`, `PRODUCT_PICKER_ENABLED`, `PROJECTS_ENABLED`, `PROJECT_LISTS_ENABLED`, `PURCHASE_COMMERCIAL_WRITES_ENABLED`, `PURCHASE_GATHER_ENABLED`, `PURCHASE_PROJECTION_EVENT_ENABLED`, `PURCHASE_RECEIPT_RECOVERY_V4`, `SALE_DELETE_FENCE_READY`, `SALE_DELETE_READY`, `SALE_DELETE_RELATIONS_ENABLED`, `SALE_RETURN_ECONOMICS_READY`, `USER_ACCESS_ENABLED`, `USER_DIRECTORY_ENABLED`

- Líneas 133–148. PURCHASE_COMMERCIAL_WRITES_ENABLED controla emisor y proyector. PURCHASE_RECEIPT_RECOVERY_V4 selecciona recuperación y withIssuer sólo dentro de esa vía. Apagar sólo recuperación deja disponible el proyector anterior si las escrituras están habilitadas. PURCHASE_GATHER_ENABLED y PURCHASE_PROJECTION_EVENT_ENABLED son independientes. El planner de ese montaje recibe gatherEnabled, sin selección explícita de stockMode limpio.
- LABOR_SCOPED_READ_ONLY es una protección positiva. Ausencia no implica sólo lectura. No usar el apagado de coordinación, índices o barreras como mecanismo de reversión. SALE_RETURN_ECONOMICS_READY requiere además coordinación escribible y SALE_RETURN_RULES_DIGEST. Verificar capacidades calculadas, incluidas las de baja.
- Líneas 2502–2503. COMMISSION_OBSERVER_ENABLED debe permanecer apagado. COMMISSION_GENERATION_ENABLED sin COMMISSION_EVENT_ENABLED impide iniciar. No retirar el receptor mientras queden eventos pendientes.

|Frontera|Acción de reversión|
|---|---|
|Antes de activar un worker o admitir operaciones|Retirar candidato, restaurar referencias y configuración anterior verificadas. Confirmar versiones y recursos accesibles.|
|Worker activado|Las cachés previas pueden haber desaparecido. Restituir conjunto anterior completo y worker compatible con su caché, comprobar controlador en cada pestaña y nueva apertura conectada. No borrar storage, intentos ni registros de recuperación.|
|Solicitud enviada, respuesta incierta|Parar acciones nuevas. Conservar ID, base e identidad. Consultar comprobante y origen con autoridad vigente. Si faltan pruebas, mantener pendiente y escalar. No reenviar ni revertir por timeout.|
|Primer compromiso, migración de stock o índice incompatible|Fin de la reversión sólo por archivos. Mantener lector, verificador y proyector compatibles hasta conciliar. No reactivar escritores antiguos ni restaurar un respaldo sobre movimientos posteriores. Exigir corrección hacia adelante o compensación autorizada y auditable.|
|Evento entregado, documento fiscal o envío externo|Preservar identificadores y constancias, conciliar con el receptor y aplicar el procedimiento específico autorizado. No repetir ni eliminar el histórico.|
