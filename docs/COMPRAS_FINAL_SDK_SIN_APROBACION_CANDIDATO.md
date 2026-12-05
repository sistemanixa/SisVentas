# Preparación y finalización SDK sin aprobación previa — contrato candidato

Estado: diseño y primer builder aislado de borradores, sin despliegue, JSON ni prueba nativa. No acredita aún el circuito completo.

## Contrato vigente: documento independiente

La decisión posterior de Root sustituye la preparación embebida descrita inicialmente: se usa `sv_purchase_exterior_drafts/$listKey`, nunca se modifica la lista original antes del cierre. El comprobante durable es `sv_purchase_exterior_draft_ops/$op`, inmutable y escrito en el mismo update SDK. No intervienen Graph, pending, active, eventos ni servidor en guardar o descartar.

Draft: `{schema:1,flow:'exterior-direct',status,revision,operationId,actorUid,updatedAt,sourceReadRevision,simulator?,documents?}`. Ops: `{schema:1,flow,kind,operationId,actorUid,listKey,inputHash,beforeRevision,afterRevision,sourceReadRevision,at}`. `inputHash` enlaza el descriptor local para resolver ACK; no es autorización ni cálculo financiero. Enable requiere `protocol.config.exteriorDirectSchema===1 && ready===true`; ausencia deshabilita.

Sólo la creación de un documento ausente recibe write en el documento. Guardar existente escribe metadatos por hoja, el subárbol simulator cerrado y documentos nuevos por SHA. Descartar existente sólo escribe hojas de metadatos: conserva simulator/documentos por falta de autoridad para cambiarlos. Los PDFs/imágenes son create-only, hasta 2 MiB, MIME/base64/tamaño coherentes y clave igual a id SHA; no URL externa. El nombre se limita a 4096 caracteres sin renombrarlo silenciosamente. Un documento committed/discarded no se reabre por el carril de guardar.

Builder vigente: `scripts/lib/purchase-exterior-draft-document-rules.cjs`. Pruebas Node: 6/6 PASS, 142 ms; sin emulador ni composición de JSON aún. El ensayo anterior de borrador embebido queda archivado privadamente y no es integrable. Las secciones siguientes conservan los requisitos del cierre, pero toda mención inicial a modificar el documento de compra/resumen antes del cierre queda sustituida por este namespace independiente.

## Preparación y descarte

La preparación sólo modifica su documento independiente y su revisión. Las decisiones y cotizaciones acordadas se guardan separadas de los originales de venta: proveedor técnico, código del proveedor, cantidad elegida, origen local/exterior/stock, precio y moneda base, cotización y gastos. El simulador histórico y los precios originales no se recotizan ni se limpian al guardar.

Descartar significa pasar esa preparación a descartada, conservando fuente y auditoría. No elimina venta/lista histórica, no aplica costos, no reserva o ingresa stock, no crea órdenes ni revierte operaciones comerciales ya confirmadas. Una preparación que ya tenga efectos comerciales requiere revisión/otro circuito; no puede disfrazarse de borrador.

Toda fila conserva identidad técnica de lista, venta y línea. Agrupar visualmente productos no fusiona sus asignaciones. Excluidos no reaparecen en el final. Se rechazan fuentes ambiguas, revisiones viejas y referencias split sin materializar.

## Confirmación final

No usa `sv_purchase_requests`, emisor ni aprobación previa. Un único `update` del SDK aplica las hojas comerciales permitidas, resúmenes, revisiones, recibo nuevo y marcadores de proyección. La intención durable registra operación/actor/esquema tipados; mismo identificador para resolver una respuesta incierta, nunca nueva compra para reintentar.

El significado comercial exacto del botón se acuerda con el modelo antes de escribir permisos: confirmar una compra pendiente de recepción no es equivalente a ingresar mercadería recibida. El plan actual `purchase-confirmation-plan` sólo reserva existencias y aumenta `enCompra`; no basta para acreditar el nuevo pedido de finalización.

Las Rules deben verificar, por fila y producto, cantidades capturadas contra fuente vigente, cantidades de stock/comprar/destino, proveedor y precio acordados del borrador cerrado, conversión y distribución de gastos, costos resultantes y variación exacta de contadores/asignaciones. Cada hoja ajena permanece intacta por ausencia de grant: identidad/cantidad/precio público/IVA/total comercial/pagos/comisiones/stock de otro destino quedan fuera.

## Álgebra y precisión

`commercial-money.v1` calcula con racionales BigInt y escalas decimales variables. RTDB Rules no ejecuta ese modelo. No se sustituye por tolerancias monetarias generales ni se confía en un costo final enviado por el cliente.

Contrato a cerrar con el modelo: cantidades escaladas, importes en unidades menores y razones explícitas, con todos los productos/intermedios acotados dentro de enteros exactamente representables. Para una razón no negativa N/D y resultado entero r de redondeo mitad hacia arriba puede probarse `(2*r-1)*D <= 2*N < (2*r+1)*D`, con D positivo, r entero y límites seguros de cada intermedio. Esto es una propuesta de ecuación, no prueba de equivalencia de todos los fletes/costos existentes.

Un histórico que no se represente exactamente no se redondea ni se reemplaza silenciosamente. El modelo debe señalar revisión antes del envío SDK; esa revisión no llama a un emisor como fallback encubierto. El alcance soportado y las excepciones deben quedar explícitos y probados.

## CAS, totalidad y replay

Cada precondición escalar se compara con OLD real; un hash aportado por el cliente no es autoridad de Rules. Las fuentes con ediciones no revisionadas necesitan comprobar todos los valores utilizados y las ausencias relevantes, no sólo `_svReadRevision`.

El recibo nuevo exige una matriz finita de pruebas encadenadas y completas de filas/productos/registros. Cada prueba valida su ecuación, identidad y hoja real del update. Ningún subconjunto o path adicional recibe autoridad por tener una intención existente. Se restringen claves, índices y tipos; no hay `.write` de contenedor ni service claims del cliente. Los ancestros heredados deben estar cerrados para que no eludan el contrato.

La misma transacción veta replay y marca dirty/pendiente. Mientras haya proyección comercial pendiente se conservan las barreras de lecturas y nuevas escrituras. Cambios concurrentes en proveedor/cabecera/línea/pago/revisión deben provocar rechazo atómico cuando sean datos usados por el cálculo o sus proyecciones.

## Proyecciones posteriores

El evento sólo deriva Graph/Pages/Accounts desde originales frescos. No ejecuta stock, ventas ni costos. Debe disponer de preimagen verificable contra el índice protegido, sin convertir un hash cliente en autorización de negocio. Una eventual preimagen enviada por el cliente sólo se acepta para proyectar después de comprobarla criptográficamente contra esa autoridad y el after vigente; nunca se marca ready ante discrepancia.

No se reutiliza el proyector actual suponiendo que existe `approval_sources`: hoy esa preimagen la produce el emisor. El nuevo contrato necesita su propia entrada verificada. Auth, lease/fence, dirty y restauración coherente se mantienen. No hay sondeo ni POST del botón a un servidor comercial.

## Próximo cierre

1. Modelo define semántica final, DTO, ecuaciones y deltas exactos; Rules revisa la matriz completa antes de grants.
2. Borrador/descarte tiene pruebas que demuestran cero paths de venta/stock/orden.
3. Final tiene positivos, subset/extra/replay/ACK incierto, SKU repetido, exclusión, fracciones, USD/FX/gastos y concurrencia reales en emulador.
4. Medir presupuesto de Rules (límite 10 MiB) sin retirar controles ni abrir árboles. El paquete vigente ocupa aproximadamente 10,03 MB; no se promete que la ampliación cabe sin medir.
5. Proyección posterior y UI prueban que no hay éxito comercial prematuro ni aprobación previa escondida.
