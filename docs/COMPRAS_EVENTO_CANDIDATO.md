# Corrección de audiencia y recuperación · 04/12/2026

La entrega técnica inicial HTTP200 no acreditaba una proyección comercial. El primer pending real quedó sin procesar por discordancia entre audience OIDC de la suscripción (URL con ruta) y el receptor (URL raíz). El titular autorizó corregir sólo receptor de prueba y una entrega técnica; estado exacto en CONTEXTO_ACTUAL. Conservar igualdad literal de audiencia y firma Google; no aceptar JWT decodificado sin verificar. Antes de activar o modificar Eventarc comparar pushConfig.oidcToken.audience REAL con PURCHASE_PROJECTION_EVENT_AUDIENCE, incluido path y barra final. Google documenta que audience identifica el destinatario y que por defecto se utiliza el endpoint: https://docs.cloud.google.com/pubsub/docs/reference/rest/v1/projects.subscriptions#OidcToken .

El pendiente existente se recuperó por su mismo ID mediante Guard/Store, sin ejecutar de nuevo la compra, y un test persistente cubre la recuperación seguida de guardar presupuesto y quitar IVA. No usar ready:true manual para destrabar un error ni borrar pending sin proyección confirmada. Los apartados históricos siguientes son evidencia previa, no estado externo actual.

# Receptor candidato de proyección de compras

Actualización 04/12/2026: el titular autorizó el corte para probar en local. Receptor255 y Rules8c0b están activos; trigger de la instancia real con entrega única, OIDC real y registro técnico retirado verificados. Hosting sigue sin publicar. Los apartados siguientes conservan el diseño y evidencia de la candidata previa; estado externo y límites actuales en CONTEXTO_ACTUAL.

Estado: receptor y bootstrap integrados en la candidata local, deshabilitados por defecto. No se creó un trigger ni se cambió IAM, reglas o configuración remota. La ruta no está desplegada.

## Contrato del evento

La intención durable nace en `sv_purchase_changes/{operationId}`. El filtro futuro debe limitarse a esa referencia, una instancia explícita y `google.firebase.database.ref.v1.created`. Eventarc entrega estos eventos RTDB por HTTP con CloudEvents y JSON; admite configurar instancia y patrón de referencia. [Documentación oficial de Eventarc](https://docs.cloud.google.com/eventarc/standard/docs/run/route-trigger-firebase-realtime-database).

El receptor acepta el formato binario: headers `ce-specversion`, `ce-type`, `ce-instance`, `ce-source`, `ce-id`, `ce-time` y `ce-ref`; el cuerpo contiene `delta` con la intención creada y `data` ausente o null. El SDK oficial Firebase Functions v2 toma `event.data.delta` para eventos de creación. No se acepta el sobre estructurado `application/cloudevents+json` ni una instrucción arbitraria `{operationId:...}`. [Implementación oficial de Firebase Functions](https://github.com/firebase/firebase-functions/blob/master/src/v2/providers/database.ts).

`cotizador/purchase-projection-event.js` comprueba cuenta OIDC invocadora y audiencia exactas, issuer Google, email verificado, sujeto y vigencia. La firma se verifica mediante `OAuth2Client.verifyIdToken`, nunca decodificando solamente el JWT. No acepta el token Firebase del navegador como identidad del servicio. [Autenticación oficial entre servicios](https://docs.cloud.google.com/run/docs/authenticating/service-to-service), [biblioteca oficial Google Auth](https://github.com/googleapis/google-auth-library-nodejs).

Sólo se pasa al proyector el identificador que coincide entre `ce-ref` y `delta.operationId`. Los originales y pendientes se vuelven a leer desde el almacenamiento configurado; importes, rutas, host o cambios propuestos en el evento no son autoridad. El cuerpo está limitado a 64 KiB. Un fallo no se confirma como éxito: retorna error recuperable sin exponer el detalle privado y deja el pendiente para la entrega concreta del evento. No hay sondeos por reloj.

## Integración local y activación pendiente

El bootstrap futuro necesita configurar explícitamente estos nombres, sin valores secretos en Git:

- `PURCHASE_PROJECTION_EVENT_ENABLED`: sólo el valor textual `true` habilita el receptor.
- `PURCHASE_PROJECTION_EVENT_AUDIENCE`: audiencia HTTPS exacta del destino.
- `PURCHASE_PROJECTION_EVENT_CALLER`: única cuenta de servicio invocadora permitida.
- `PURCHASE_PROJECTION_EVENT_INSTANCE`: instancia RTDB única.
- `PURCHASE_PROJECTION_EVENT_SOURCE`: origen CloudEvents exacto, incluida ubicación e instancia.

La ruta candidata es `/internal/purchase-projection-event`. El índice construye el proyector bajo Guard/Store sólo con bandera activa, verifica mediante `OAuth2Client.verifyIdToken` y limita `readBody(req,limit)` antes de parsear. Tres pruebas ejecutan el inicializador y router exactos: deshabilitado sin leer el cuerpo, evento autenticado durante pausa comercial y error recuperable sin filtrar información interna. No equivalen a arrancar toda la imagen ni a verificar una entrega de Google.

El trigger sólo despierta el proyector tras crear una intención; el botón de Compras escribe con SDK a Firebase y no llama esa ruta. El proyector mantiene índices y pendientes; no repite agrupaciones ni movimientos comerciales. La cuenta invocadora, el destino y sus permisos deben revisarse antes de cualquier activación. No se presupone que Eventarc ni esta ruta estén desplegados.

## Evidencia y límites

Veintidós pruebas del adaptador y once del proyector aprobadas: deshabilitado, caller/audience/issuer/vigencia, referencia y tipo de evento, tamaño, formato, identidad de operación, reintento, recibo repetido, consumo de capacidad y cambios concurrentes. Verificación criptográfica real contra Google y entrega real de Eventarc no ejecutadas; las pruebas inyectan un verificador ficticio y verifican cómo se invoca la biblioteca. La prueba nativa integrada de reglas/proyector pertenece al paquete de Empleado 1. No declarar habilitadas las ventas reales por estos resultados.

La integración nativa local posterior pasó 18 casos con SDK Web real, índice genuino, Guard/Store y reglas candidatas en emulador: agrupación, proyección y replay sin repetir, más 17 negativos. Fuente del ensayo: `test/purchase-joint-direct.native.cjs`, opt-in con snapshot revisado. Ninguna escritura remota.

El cierre final del ensayo incorporó el marcador original obligatorio y su lectura puntual, llegando a 20 casos aprobados. No acredita una imagen efectiva: la comparación del Guard RAW de la revisión 254 contra la base Git detectó diferencias previas, incluidas desactivaciones deliberadas de proyecciones. Una futura composición debe aplicar exclusivamente los hunks de esta operación sobre las hojas efectivas, conservar las desactivaciones y el resto de módulos/configuración, cotejar dependencias y repetir la nativa con esos bytes. No copiar Guard, Store, Runtime ni index completos del repositorio sobre la imagen publicada.

Se compusieron después seis hojas offline preservando el RAW histórico de 254: 20/20 nativos aprobaron con 68 módulos RAW cargados y sin fallback de backend a Git; inicializador/router RAW 3/3, factory Runtime RAW sin red/credenciales en reposo. Es evidencia local de composición, no una imagen subida ni una nueva atestación del efectivo remoto; se exige cotejo fresco antes de cualquier corte autorizado.

Antes de activar: verificar soporte regional y condición preview de Eventarc para RTDB, cuenta invocadora y audiencia; preparar un corte recuperable y comprobar entrega autenticada con una intención ficticia acotada. Revisar costo por evento y transferencia bajo el control mensual vigente antes de crear infraestructura. No hay polling ni infraestructura nueva activa; no se promete un costo exacto ni un límite por alertas.

La documentación oficial consultada el 04/12/2026 limita estos triggers RTDB a `asia-southeast1`, `europe-west1` y `us-central1`, coincidentes con la instancia. Eventarc Standard no cobra por eventos de fuentes Google, pero transporte Pub/Sub y receptor Cloud Run pueden facturar; revisar su uso conjunto y no prometer costo cero. Para una prueba conectada, configurar explícitamente una entrega sin reintentos automáticos; para producción revisar retención/reintento acotados y tratamiento de entrega fallida antes de habilitar. Un evento fallido conserva el pendiente: nunca lo borrar para ocultar un fallo. [Ubicaciones](https://docs.cloud.google.com/eventarc/docs/locations), [precios](https://cloud.google.com/eventarc/pricing), [reintentos](https://docs.cloud.google.com/eventarc/docs/retry-events).
