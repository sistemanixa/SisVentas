# OT primarias y eliminación de duplicados · revisión local 30/11/2026

Fuente integrada e0e2c32b sobre la publicación web3.22.11/revisióncotizador-ot-circuit-231. Este bloque prepara web3.22.12; no acredita despliegue ni cambios en las OT reales208/209.

## Problemas encontrados

Dos constructores de OT desde ventas usaban sólo los registros cargados en navegador. Uno reservaba un ID provisional y devolvía antes de confirmar, otro creaba OT y después guardaba el vínculo de venta por separado. El bloqueo de clics no impedía otro intento posterior/dispositivo. El resolvedor mezclaba referencia explícita y vínculo inverso en un mismo find: podía mostrar208 aunque el campo venta.otId apuntara209. Además la reparación de un reclamo podía reemplazar la OT principal por la visita del reclamo.

La lectura puntual autorizada encontró ambas OT con igual venta técnica, sin actividad física ni firma; la referencia otId de la venta apuntaba209. No se persistieron originales ni se eliminaron/reasociaron registros reales. La causa técnica de que puedan duplicarse está demostrada en el código; no se atribuye cada alta histórica a un clic, usuario o momento concreto sin evidencia.

## Cambios

Un único comando servidor crea OT y vincula venta en un PATCH coordinado; una OT primaria existente se reutiliza, dos se rechazan para revisión. Índice compacto certificado y originales puntuales, sin descargar la colección original de OT. Auth/permisos/venta/índice/originales se revalidan. Recibo guarda identidades y el original actual se hidrata tras ACK; contador puede dejar un hueco si falla, nunca otra OT confirmada. Guard rechaza la creación legacy de origen venta sin el comprobante privado del comando. Las visitas de reclamo y ediciones existentes conservan su circuito.

La interfaz usa el vínculo explícito antes del inverso, muestra conflictos y no autorrepara/crea ante ambigüedad. Reclamos conservan sus enlaces sin reemplazar la principal. La eliminación puede confirmar un par concreto: primero conservar la elegida en la venta (sólo tres referencias, no OT/stock/pagos), luego usar el borrado nativo de la duplicada sin actividad. Si falla la segunda operación, la conservada sigue vinculada y la duplicada permanece para reintento. No se presenta como una transacción única de ambas operaciones ni se borra automáticamente al abrir.

El borrado conserva todas sus fuentes, pasadas, digests, firmas y controles. Sólo se superponen lecturas independientes con máximo6; no se afirma menor transferencia ni consultas. Fuente y reversa de programación en OT_DELETE_READ_WAVES_20261130.md. El comprobante firmado anterior no certifica un artefacto nuevo: la procedencia del overlay y la comparación de bytes nativos deben verificarse por separado antes de publicar.

Compras conserva el canal de scrollbar al bloquear el fondo del modal y permite proveedor/número/producto en la búsqueda. No altera órdenes recibidas, importes ni stock.

## Validación y límites

Puerta vigente completa sobre e0e2c32b:12262casos=12102PASS+15FAIL+145skip,0cancel,exit1. Los15rojos fueron1regresión real de clavesUnicode del hook global y14fixtures del circuito anterior (2soporte,12constructor/checklists). El hook ahora acepta claves RTDB canónicas, sin ampliar las claves del nuevo comando. Los tres archivos completos se reejecutaron30/30PASS, conservando todas las comprobaciones físicas y de historial. No se etiqueta la puerta original como exit0. Focal final cliente/recuperación/cancelación54/54PASS; se evita otro comando automático cuando ya hay una referencia explícita conocida y no se reutiliza para crear una OT nueva el recibo exitoso de una ya eliminada. Chrome ficticio390/1280: referencias explícitas, duplicado visible, visitas legítimas, cero escrituras al abrir. Compras390/768/1280 conserva nodos/columnas/fila/página/scroll durante el modal y encuentra proveedor fuera de primera página. No es validación de todas las operaciones del sistema ni prueba financiera con datos reales.

Emulador RTDB con Rules actuales exactas SHA584d70837301c3cdb768bae2d041fa39006e5fa8051abde8c64a00378c2cd9eb:2/2PASS HTTP→Guard/Store→PATCH/claims→SDKWS, create+sale+CC/Pages/Graph, replays y veto legacy/SDK; relink conserva ambas OT y stock físico. Runtime del checkout, no equivalencia de bytes de toda la imagen nativa. Un primer fixture activaba un proyector Dashboard PROPOSAL sin grants; se corrigió esa configuración ficticia, no las Rules ni el PATCH de negocio. Un diagnóstico de cobertura del emulador provocó OOM de su JVM; se reinició el emulador propio sin ese diagnóstico, nunca se ampliaron recursos productivos.

Inspección de imagen activa231: cuatro módulos derivados por cambios exactos, reversa RAW íntegra al nativo; dos módulos nuevos, resto de capas conservado al preparar el artefacto. No se copian los cores Git sobre el servidor. Procedencia nueva se registra separada del corte operativo firmado anterior: no se modifican ni inventan pins/firmas. Pendiente publicación y comprobación externa al escribir esta sección. No ejecutar automáticamente la eliminación209 ni cambiar datos por este documento.

## Cierre externo

Publicado fuente bae0de53cfbc054a2b7b4fb8ac823f6bb6d533e5: revisión cotizador-ot-primary-232/100%, Hosting518a998f166527f1/web3.22.12 y aviso oficial verificados. Se preservaron configuración, capas anteriores y cabeceras. Nueva capa sólo6archivos con cuatro reversasRAW y dosmódulos nuevos. Ninguna OT real se eliminó ni se reasoció; la confirmación irreversible de209 conservando208 sigue siendo una acción posterior del titular. Local12recargado; apertura de detalle realenIABfallaconFetchantesydespués, noseafirmaéxitorealdeese paso. No ocultar ese límite con los resultados del entorno ficticio.
