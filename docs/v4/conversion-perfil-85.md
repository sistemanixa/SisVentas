# Conversión de presupuesto con cambio de perfil

**Decisión de alcance.** Los ocho cruces de profile85 acreditan en RAM una sola venta y la conservación de su atribución. Queda pendiente la admisión del lote bajo las reglas de la instalación. La consulta de un comprobante no autoriza una conversión.

## Ocho cruces
V3 f6d65558 y V4 85eea3b3, servicio de laboratorio 22f. Dos contextos con diarios independientes parten del mismo presupuesto aceptado. El primero obtiene el bloqueo por compare. El segundo se detiene durante el bloqueo sin enviar. La respuesta de atomic se pierde tras el commit. El segundo reingresa y la primera pestaña consulta al recuperar su perfil inicial. Los números siguen el orden de profile85.tap.

| Caso | Primero → segundo | Cambio sintético | Reentrada con el doble | Consulta de contraste |
|---|---|---|---|---|
| 1 | V3 → V4 | u pasa de admin a técnico tras authorize de atomic | Reutiliza | confirmed |
| 2 | V3 → V4 | v admin en segundo contexto | Reutiliza | 409 |
| 3 | V3 → V4 | u inactivo después del commit | Lectura denegada por el doble | 403 |
| 4 | V3 → V4 | u pasa a técnico antes de authorize de atomic | Reutiliza | confirmed |
| 5 | V4 → V3 | u pasa a técnico tras authorize de atomic | Reutiliza | confirmed |
| 6 | V4 → V3 | v admin en segundo contexto | Reutiliza | 409 |
| 7 | V4 → V3 | u inactivo después del commit | Lectura denegada por el doble | 403 |
| 8 | V4 → V3 | u pasa a técnico antes de authorize de atomic | Reutiliza | confirmed |

Dos commits por caso, bloqueo y conversión. Contador +1, importe original y vínculo recíproco intactos, ciclo presente cuando inicia V4. Cero escrituras de la segunda versión. El UID u coincide en creador original, creación, conversión y responsabilidad. No se probaron cuatro personas distintas. El control exploratorio de inactividad previa se detuvo en una aserción del doble y queda fuera de los ocho.

## Orden de autoridad
1. El arnés usa identidad sintética. test/helpers/historical-reference-chain.cjs, líneas 14 y 19, construye perfiles con acciones explícitas de OT. tienePermiso y permisoModulo devuelven true. test/helpers/labor-ui-flow.cjs, líneas 20 y 29, comprueba actor conocido al leer, guarda vigente, cuenta activa, retiro de guarda y comprobante al confirmar. No evalúa las reglas por destino.
2. En el servicio 22f, cotizador/labor-write-gateway.js, líneas 28–50, comprueba método, ausencia de Ver como, token, perfil activo y rol admitido, incluido técnico. El verificador simulado devuelve sólo UID. Cada envío se autoriza por separado. Las líneas 52–109 validan forma y comparaciones con originales leídos como usuario. La conversión legacy-atomic entra en modo user sin fijar revisión inicial de rol. La actualización se prepara en la línea 247.
3. cotizador/labor-guard.js, líneas 244–256, agrega recibo con actorUid y digest, ejecuta controles finales aplicables y entrega el lote al almacén. La revalidación específica de financialAction de retorno a presupuesto no se aplica a esta conversión. El almacén real tendría que someter el lote a la autoridad efectiva de cada destino.
4. La consulta de contraste invoca authorize y resolve en otra instancia sobre el mismo árbol, con ID y huella proporcionados por el ensayo. Gateway líneas 254–261 y guard línea 57 exigen contexto activo y coincidencia del UID y digest del recibo. No transfiere el diario ni demuestra que otra pestaña conozca el intento. La consulta propia posterior se confirma con el perfil inicial restituido sin nueva escritura.

## Cotejo estático de Seguridad
Seguridad informó igualdad de los subárboles presupuestos, ventas y contadores de dos archivos locales de reglas con SHA-256 siguientes.

- a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87
- 14968e98c394536c710d19e405d07a6fbcbc55003ef6567aaa1cca52e3aa095c

La escritura de estado y vínculo en presupuestos/$key en modo user requiere perfil activo, acceso vigente, módulo presupuesto, crear o editar y responsabilidad compatible. Policy.build sin módulos bloqueados deja venta y presupuesto disponibles. La semilla sólo especifica acciones de OT y el técnico puro no hereda crear ni editar presupuestos. Ser responsable con el mismo UID no satisface ese requisito. Si ese perfil permanece al evaluar el lote, se espera el veto de toda la actualización. Es una conclusión estática. No hubo evaluación nativa ni se deduce un veto universal ante un cambio de rol que conserve permisos. Tampoco se deduce admisión de los demás perfiles.

## Relación con altas y reversión
Los [ocho casos de altas](compatibilidad-altas-venta.md) son otra matriz, seis de conversión y dos de altas manuales. La reutilización depende del mismo presupuesto. Una alta independiente con otro identificador puede crear otra venta. No deduplicar por total ni cliente. Antes de volver, conservar pestaña, base y usuario de origen, verificar vigencia y consultar el ID y huella originales. Releer bloqueo, presupuesto, venta, número, ciclo, vínculo, importe y atribución. Ante discrepancia, falta de acceso o de diario, suspender y conciliar por autoridad. No repetir ni copiar claves.

## Compatibilidad y evidencia
Entre 85eea3b3 y 807f3f83 el único cambio de js corresponde al ancla de retorno y al aviso de edición en SVBudgetLevels y abrirEditorPpto. Se renovó BUILD_CACHE. No cambian controlador de conversión, recuperación, gateway, guard ni auxiliares del arnés. Compatibilidad de código por inspección. No se ejecutó la suite sobre 807f3f83. El arnés original compara el árbol completo de js y test con 85eea3b3 y requiere esa revisión para reproducirlo. No relajar ese control. El servidor ensayado es 22f, no el cotizador de Git ni una instalación.

Paquete de evidencia profile85.tar, SHA-256 6CDF9207CB1ED215C4EFF1F31BC6BD6A37E010E4E3EC1C04E057774DF3540F81. Contiene test/profile85.cjs, profile85.tap y profile85.md con requisitos. Sin navegador, red, comprobación de despliegue ni aceptación comercial.
