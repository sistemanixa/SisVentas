# Compras por Firebase directo: alcance local

Continuación solicitada el 04/12/2026 sobre main16f7044c y webv3.23.6. Los cambios nuevos de esta copia no están publicados ni activados. Este inventario no acredita una migración terminada.

## Candidata actual: edición de preparación

`list-edit` permite al administrador con Compras editar nombre, simuladorv6 y comprobantes de una preparación existente sin confirmación. No cambia ítems originales, ventas, costos aplicados, órdenes, stock ni auditorías históricas. Escribe exclusivamente hojas modificadas, resumen, revisión, intento inmutable y pendiente. Guarda un puntero a la última operación de proyección; la pantalla escucha ese puntero y un pendiente como máximo, descarta callbacks viejos y conserva edición/foco/scroll mientras verifica. El escritor espera esa operación y recupera el mismo ID ante ACK incierto, sin reintento automático de compra.

21nativosPASS con SDK real, receptor con identidad ficticia, Runtime/Guard/Store de la clausura259 y únicamente proyector candidato: Graph/Pages/Accounts/pertenencia genuinos, índices comerciales ajenos idénticos y replay sin otro commit. Dependencias del servidor verificadas dentro de la clausura, sin fallbackGit. Rules candidatas extendidas offline desde8c0b, no remotas. Dos UI390/1280PASS y capturas inspeccionadas, sin desborde; veto de acciones, cierre/listeners y conservación de foco/scroll/entrada. Focales de recuperación y watchersPASS. Falta puerta general y activación futura autorizada;8765/8766 siguen intactos.

Base externa comunicada y documentada en CONTEXTO: backend259, Rules8c0b y Hosting3.23.6; agrupación `joint-create` ya activa. La candidata `list-edit` requiere revisar su delta de Rules/proyector antes de cualquier corte. Separación, creación de preparación, órdenes, recepciones y costos siguen pendientes con contratos propios. Las secciones de implementación inicial que siguen son antecedentes de joint-create, no el estado externo actual.

## Antecedentes de la integración inicial de joint-create

La candidata implementa sólo `joint-create`: SDK autenticado, cinco lecturas puntuales para cuatro fuentes más clave nueva y un update atómico; no llama al escritor HTTP ni descarga colecciones comerciales completas. Conserva productos y auditoría de las fuentes y agrega únicamente puntero/revisión/operación. La conjunta nueva conserva `purchaseOperationId`, ligado al intento inmutable; el formulario escucha ese pendiente por clave, sin polling. No se habilitó el carril en Firebase real.

El receptor y el hook privado Guard/Store ya están integrados en el código candidato y apagados por defecto. La proyección usa evidencia fresca, no vuelve a ejecutar la compra y conserva el intento durable. Las pruebas nativas incluyen índice genuino y Rules candidatas; fuentes, ventas, pagos y stock ajenos permanecen iguales. El inicializador/router exacto también se prueba con identidades ficticias, sin arrancar toda la imagen ni acreditar firma Google o entrega Eventarc reales.

El bloqueo por índice pendiente es global en esta primera candidata: las operaciones que requieren relaciones actuales fallan cerradas hasta completar la proyección. La pantalla específica explica el pendiente. No quitar el índice ni ocultar esta condición para activar otros flujos.

La publicación web sigue pausada. El 8765 y su cola de PDF no se recargaron; el 8766 conserva la versión pública. Para probar las ventas reales hace falta autorizar después un corte externo de Rules, backend y evento, comprobar su entrega y recién preparar la interfaz local conectada; localhost no aísla la base real.

## Diferencial de permisos identificado

La reproducción inicial que permitía agrupar no incluía el índice `sv_sale_delete_relations`. Empleado 1 identificó que las reglas efectivas cambian la admisión cuando ese índice existe: requieren el escritor compatible y sus relaciones. Ese índice está activo en producción. Un emulador con reglas exactas pero sin esa configuración no acredita la escritura en producción. La prueba completa debe incluir índice, cobertura, identidad y configuración representativos, además del documento y resumen de Compras.

Resultado confirmado por Empleado 1 con SDK nativo: lecturas de los cuatro hijos y de la clave conjunta nueva autorizadas; PATCH conjunto rechazado al sembrar el índice genuino, sin crear conjunta. También rechazados los deltas SDK de metadatos de compra de la venta y de costos/recepciones. Sin operaciones reales nuevas. Esto descarta un arreglo exclusivamente frontend como solución completa.

No se permite resolverlo quitando ese índice, simulando claims del servicio, desactivando las protecciones de eliminación o dejando relaciones incompletas. Tampoco corresponde afirmar que basta recargar el cliente. Si el carril nuevo exige reglas diferentes, la prueba local se realiza con una candidata; activar esas reglas remotamente constituye un cambio externo pendiente de autorización, aunque la interfaz se sirva por localhost.

## Contrato recomendado para la candidata

Una escritura SDK atómica conserva original, resumen, revisión, intención durable en `sv_purchase_changes` y marcador en `sv_purchase_pending`. El cliente nunca declara hashes privados del índice ni elimina intenciones o pendientes. Un proyector por evento Firebase lee fuentes frescas, calcula los índices bajo el bloqueo vigente, revalida revisiones y elimina únicamente su marcador pendiente en el mismo commit. La intención permanece para confirmar un ACK incierto. Debe ser idempotente ante eventos repetidos o fuera de orden; no vuelve a ejecutar reservas, costos o recepciones.

La candidata de agrupación comprende hasta veinte fuentes y una conjunta. Cada fuente declara `sourceIndex` string que permite verificar su posición en `sources` mediante reglas. El SDK marca únicamente `config/ready:false` junto con el pendiente validado y sujeto al bloqueo global. Nunca puede escribir `ready:true`. El proyector restaura `ready:true` sólo cuando el snapshot de pendientes contiene únicamente la operación cubierta y continúa igual antes del commit.

Proyector preparado en `cotizador/purchase-relations-projector.js`, sin integración activa: requiere `stageProjection` confiable para un hook acotado del guard; el guard vigente prohíbe actualizar Graph mediante su `update` genérico. `consume(plan,scope)` verifica una capacidad privada de uso único creada exclusivamente por `process`; un plan fabricado, modificado o perteneciente a otro scope no permite escribir rutas arbitrarias. Once pruebas propias verifican proyección, conservación de intención, entrega repetida, orden de eventos, campos/índices falsos, revisiones, referencias ajenas, carreras de fuentes, nuevos pendientes y capacidad privada. Alterar el mapa público de snapshots tampoco anula la comparación privada. No equivale a prueba nativa completa del nuevo carril ni a migración de todo Compras.

La puerta general de esta copia antigua comenzó con 285 archivos, mostró fallos fuera del conjunto focal y fue interrumpida. No se modificaron expectativas para hacerla pasar ni se atribuyó una causa sin diagnóstico. La puerta de integración debe ejecutarse sobre la candidata congelada de Empleado 1, con los mismos archivos que se probarán nativamente.

Las operaciones críticas que usan el índice deben comprobar pendientes antes de descubrir referencias y antes del commit. Validar sólo fingerprints conocidos no detecta una preparación nueva aún ausente del índice. Ante fallo del proyector, conservar el pendiente y bloquear esas operaciones con explicación recuperable; no ignorar el pendiente ni hacer sondeos por reloj.

El alcance requiere candidatas de reglas, proyector y consumidores críticos, además del frontend. Comenzar por agrupación/separación y completar luego cada fila del inventario; cada etapa conserva sus garantías y no acredita automáticamente las restantes. La activación de infraestructura remota sigue fuera del alcance de esta etapa sin publicación.

## Transporte comprobado

`firebase.js` instala `SVOperationalWrites` con el SDK autenticado antes de instalar `SVLaborWrites`. `operational-writes.js` lee registros seleccionados y envía un update multipath con documento, resumen, revisión e identificador de operación. La compra conjunta llama ese objeto directamente. Sin embargo, `SVLaborWrites.install` reemplaza después los wrappers globales `fbSet/fbUpdate/fbPush/fbRemove/fbRunTransaction`: listas y órdenes están en su lista de rutas protegidas. Por tanto, ver `window.fbRunTransaction` en Compras no demuestra transporte directo. Hay que comprobar la referencia exacta llamada, no sólo el escritor capturado.

| Acción | Transporte actual | Trabajo requerido |
| --- | --- | --- |
| Reunir preparaciones | SDK `joint-create` activo | Mantener contrato publicado e idempotencia |
| Separar preparaciones | Llamada SDK sin contrato tipado admitido | Preparar contrato propio; no anunciar funcional por usar SDK |
| Borrador, nombre, comprobantes | Candidata SDK `list-edit`; publicación anterior conserva su transporte | Completar puerta y posterior corte autorizado de Rules/proyector, sin habilitar costos |
| Órdenes y recepción operativa | Wrappers de órdenes protegidos; inventario independiente llega al SDK operativo | Mantener recibos idempotentes y reservas por destino; revisar operaciones conjuntas con OT |
| Crear preparación desde venta | Transacción global de lista y vínculo de venta protegidos | Adaptador acotado para lista, vínculo y estado de compra |
| Aplicar/cancelar costos de compra | Lista directa; venta protegida | Preservar diario durable, comparación de campos y proyecciones |
| Generar/cerrar compra | Mixto por wrappers: listas/órdenes y estado de venta pueden pasar por escritor protegido | Inventariar cada llamada y unificar referencias/recuperación |
| Conciliar recepción con venta | Inventario independiente directo; operaciones combinadas y costos de venta protegidos | Mantener aplicación por línea y recibo exactamente una vez |

## Contrato mínimo del adaptador pendiente

- Capturar identidad, sesión, revisión de permisos y referencias seleccionadas. Rechazar suplantación y cambio de sesión.
- Actualizar solamente campos del circuito de compras. No permitir por esa vía editar cobros, precios de venta, descuentos, comisiones o identidad del cliente.
- Validar existencia y elegibilidad actual de cada venta y preparación. Rechazar agrupación duplicada, órdenes existentes, finalización y registros desconocidos.
- Conservar documento/resumen/revisión y las proyecciones realmente afectadas. Comparar contra la versión vigente antes de cualquier cambio.
- Guardar un identificador estable por operación y poder verificar un ACK incierto antes de repetir. Evitar duplicar reservas, ingresos, costos o recepciones.
- No retirar `ventas` del escritor protegido global ni usar un SDK sin las validaciones del contrato como arreglo del rechazo.

## Puerta de aceptación

Reproducir primero el rechazo con reglas efectivas y datos ficticios. Luego verificar agrupación, separación, borrador, aplicación/cancelación, confirmación, recepción parcial/completa, stock por destino, conflicto entre sesiones, permisos insuficientes y recuperación tras corte. Acreditar cero llamadas al escritor del cotizador en las acciones migradas, no sólo en la apertura del selector.

No desplegar reglas ni cambiar configuración remota durante esta etapa. Si las reglas actuales no admiten el contrato directo, preparar y probar una candidata acotada; su activación queda pendiente de autorización. No repetir operaciones reales para probar.
