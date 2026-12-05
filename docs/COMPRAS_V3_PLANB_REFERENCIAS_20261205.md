# PlanB de referencias: candidato pendiente de validación nativa

No reemplaza la evidencia de 4111/39bc ni está activado.

## Referencias y compatibilidad

El guard completo de veinte referencias permanece en parent.write y en la prueba S3 central del record. También se exige en parent.validate cuando el registro sobrevive. La excepción de validación utiliza el mismo approvedRecord del builder: recibo nuevo, schema2, actor/operación, prueba exacta y operación posterior del original.

Los grants legacy descendientes conservan veto a splitBase y veto SDK a splitManifest; con manifest previo exigen que sobreviva su propia fila. El resumen usa su propia fila, no la existencia del original. Esto cierra el borrado por últimas hojas mientras el padre está referenciado. No se conceden nuevas escrituras de parent. El Gateway legítimo debe seguir pudiendo modificar y borrar un padre liberado: es un control obligatorio, todavía sin resultado nativo en este checkpoint.

Se agregan los dos campos constatados en la captura ficticia de separación: desagrupada=true en original/resumen y eliminación únicamente de compraConjuntaId previamente existente y técnicamente válida. No permite crear ni reemplazar ese puntero.

## Evidencia separada

- PlanB previo al deduplicador: 33/33 Node, sin omisiones. Incluye fuente/resumen por últimas hojas, parent liberado, caso clásico sin manifest y excepción S3 sin parent.write.
- JSON privado 42f0858062f7a6e432104fc49e91e341c4611f1a24b05127acac54e451c4fe7d: 10.018.233 bytes, margen 467.527. El Native Gateway/Guard/Store RAW agotó setup60s; **cero subcasos ejecutados**. No acreditó autoridad ni equivalencia.
- Control independiente 39bc con log GC, mutex y heap por defecto: compiló200 en56.028,79ms; a52s CPU103% de un núcleo, memoria privada1.903MB, memoria global disponible>13GB y sin paginación. No demuestra una causa exclusiva ni modifica el plazo.

## Incrementos estáticos posteriores

withScalarSafety agrega siempre las guardas escalares y de bindings a un cuerpo parentetizado, sobre una copia congelada de bindings. Un WeakSet privado reconoce únicamente esas funciones; Groups evita repetir las mismas guardas externas para ellas. Callbacks ajenos/bound/proxy conservan la protección externa; contenedores no cambian. Revisión estática favorable del auditor, pero **la implementación final y los tests añadidos aún esperan Node/native**. No se ha generado su JSON final.

La identidad manual de propuesta queda cerrada a edit-order: par sourceIndex/sourceHash o newRow:true, mutuamente excluyentes. No se persisten ni otorgan escrituras de negocio. El modelo/UI son de Root/Empleado2; el helper de Rules y sus tres tests aún no se ejecutaron. No se agregaron grants de imagenUrl/proveedorUrl ni excepciones para borrar archivos históricos.

Root mantiene otra puerta de publicación, que excluye Compras. Durante ella no se ejecutan generadores intensivos ni Java/Chrome de este chat. Las siguientes pruebas usarán la traba del sistema con catch ocupado→exit75; no se cambia el límite de setup. SourceIndex/URLs, recuperación histórica, referencias nativas, cadena completa y visual siguen pendientes. No se modificaron Hosting, reglas remotas, puertos8765/8766 ni registros reales desde este chat.

## Recheck del snapshot 8c47

Fuente d0f759954bf6572e34f492e11a7caade168a6466: once archivos pasan node --check y 39/39 verificaciones Node pasan sin omisiones. Incluyen deduplicación y contrato estricto de identidad manual, anteriormente pendientes. JSON privado SHA256 8c47ea7b11b1fd2ebb8ca4a77df92f16cd45cc6105ae297bcd2f4407a494ff29, 9.951.258 bytes, margen 534.502 al máximo de 10MiB.

La prueba NativeRef RAW sobre ese JSON, ejecutada sola bajo mutex, terminó exit1 en 61.540,98ms: el PUT de reglas agotó el límite original de 60s durante setup. Cero subcasos funcionales ejecutados: no acredita referencias ni Gateway liberado. Se preserva el rojo en purchase-planb-8c47-reference-native.private.log, artefacto local privado. El helper cerró Java y el comando liberó la traba; no se inició otra prueba. No se elevó timeout/heap, no se concedieron rutas URL ni se activó nada remoto. Siguiente paso: revisar estáticamente el costo de expresiones/regex antes de acordar otra prueba nativa.

## PlanC: bindings equivalentes y compilación aislada

Se cambia únicamente dynamicSafety: ASCII no vacío con longitud máxima 160, conservando los tres nombres reservados. technicalPointerOldGuard, tipos, metadata y regex de rutas no cambian. Regresión cubre ASCII completo, Unicode, vacío, 159/160/161 y nombres reservados. Once node --check y 40/40 Node PASS sin omisiones.

JSON privado SHA256 8a0b3a323b22f169e8deb016934c343b207c388c37970c59b20620d428168a39, 9.973.341 bytes (margen 512.419). Compile-only bajo mutex respondió 200 en 57.144,3159ms con el mismo límite de 60s. Java cerrado y traba liberada; no hubo casos RuntimeRef ni escrituras comerciales. Esto acredita sintaxis/compilación, no equivalencia funcional nativa ni mejora causal definitiva frente al control previo. Siguiente: referencias/Gateway RAW con este archivo congelado, después controles de admisión y recorrido completo. Sin remotos ni datos reales.

## PlanC: referencias con Gateway/Guard/Store RAW

El mismo JSON 8a0b3a323b22f169e8deb016934c343b207c388c37970c59b20620d428168a39 pasó NativeRef: 12/12 controles (once subcasos y padre), cero omisiones, 60.387,2242ms totales. Cada uno de los hijos A, B y stock conservó el bloqueo nativo 401/403 frente a cambio de nombre, simulador o borrado del padre; después de liberar todas las referencias, Gateway permitió actualizar y borrar el padre. Se cargaron 78 módulos RAW sin fallback Git. Log privado purchase-planc-reference-native.private.log. Java y mutex cerrados; ninguna otra prueba iniciada.

Alcance: snapshot de clausura259 para ese recorrido, no imagen efectiva completa; Root informó backend260 con overlay de Cobranzas que una futura composición debe preservar. No hubo activaciones de Compras ni datos reales. Quedan adversarias Group sobre este freeze, separación/materialización/recuperación completas y la identidad manual con RAW actualizado; este verde no acredita todo el circuito.

## PlanC: controles Group y archivo histórico

Mismo JSON 8a0b sin cambios de fuentes durante la prueba: 23/23 controles nativos (22 subcasos y padre), cero omisiones, 69.760,2722ms totales. Se admiten hojas escalares de archivo nuevo y borrado del diario pendiente; se rechazan overwrite/borrado del archivo existente, creación vía permiso de borrado, objetos/borrado contenedor, tipos erróneos, ruta/profundidad/desbordamiento de proveedor, claves reservadas y espejo de archivo indebido. Incluye base retenida y padre referenciado inmutables, padre liberado en operación posterior. Log privado purchase-planc-group-legacy-native.private.log. Java/mutex cerrados; ninguna otra pesada iniciada.

Son pruebas de admisión con aprobaciones ficticias privilegiadas: no acreditan recuperación histórica ni cálculos de negocio de extremo a extremo. No se agregaron permisos URL ni se activaron reglas remotas. Se conserva aparte RuntimeRef12/12 y Node40/40.

## Enlaces e imágenes de filas manuales: candidato posterior

Contrato auditado: fuente ordenes/items/índice/{imagenUrl,proveedorUrl} admite SET/overwrite/delete sólo con el gate escalar y recibo nuevo exacto ya existente. El emisor conserva RAW fresco ligado a identidad de índice/hash y hash de orden; request no admite URLs. Imagen nueva hasta 4MiB+64 caracteres, proveedorUrl hasta4096; borrar valor escalar histórico no depende del tope anterior. El espejo incluye sólo proveedorUrl por Model.excluded; no imagenUrl. No autoridad nueva en contenedores ni objetos. Exceso al mover requiere revisión/rechazo atómico, nunca recorte.

42/42 Node sin omisiones y once node --check PASS; nuevos controles de rutas/tipos/límites y eliminación escalar larga frente a objeto. JSON privado 48f78e37b341903f3feab4c192bf7ce09976b6018b30f9bd824cd30bf086a633, 10.003.193 bytes, margen482.567. No compilación ni prueba nativa de este incremento todavía. Los verdes anteriores pertenecen exclusivamente8a0b. Mutex liberado tras medición; no Java/Chrome ni activación remota. Falta emisor/SDK/proyector con dos filas, SKU repetido y movimiento conservando RAW, más UI.

## Primer ensayo nativo de URLs: setup sin casos

Sobre JSON48f78, ServiceRoot SHA2566d93887c33eeb69132f26457f31736fc14f05071ce63ce2d30d43c9b2ca3396e y RAW260235JS, el archivo Root purchase-v3-manual-historical-identity.native.cjs terminó exit1: tres fallos de setup PUTRules60s, cero guardados, cero recorridos Browser y cero verificaciones de falsificación ejecutadas. Total185.574,3965ms. Los escenarios SKU único y repetido duraron61.392,5994 y61.831,7188ms respectivamente. Log privado purchase-manual-urls-native.private.log. Java/helper y mutex cerrados; no otro ensayo iniciado.

No acredita fallos del modelo ni éxito de enlaces. Se preservan Node42/42 y los verdes de8a0b separados. Root/auditor identificaron que60s era cota de preparación del arnés, no requisito funcional; Root preparará un presupuesto explícito de120s exclusivamente para compilación offline de Compras, conservando límites de negocio/UI y las aserciones. Ese cambio no se aplicó durante esta corrida ni se reintentó automáticamente. Próximo ensayo requerirá coordinación tras Chrome de Root; sin remotos ni registros reales.

## Rango de índices de recuperación: corrección posterior

La captura ficticia mOcMYr de recover-journal contiene148targets,31preconditions y2records. La evaluación estática de proofs sobre48f78 detectó22fallos, exclusivamente once hojas movements/1 del diario borrado y once del archivo creado. INDEX=(0|[1-9][0-9]) omitía1..9; el DTO limita esos arrays a100 elementos. Se corrige solamente a(0|[1-9][0-9]?), sin modelo ni contenedores nuevos.

Regresión exhaustiva0..99 para siete nombres de índice, rechazo100/01/00/negativos;43/43Node y13node--check PASS sin omisiones. JSON2e0a650c559988d62aa14ee015cbc47e15214347e6ab9bd6a2a5993544fb5329,10.003.436bytes,margen482.324; composición Service6d938 exacta. Misma captura evaluada estáticamente:181proofs,0fallos; esto no sustituye emulador ni prueba de recuperación completa.48f78 permanece intacto. Mutex Node liberado, sin Java/remotos/datos reales. Root coordina siguiente nativa.

## Recuperación del remito: nativa aprobada tras corregir el índice

Archivo Root purchase-v3-split-recovery.native.cjs filtrado por recuperar el remito histórico, JSON2e0a exacto y RAW260235JS:1/1 caso seleccionado PASS,0fail/0skip según TAP de Node22; el circuito Split quedó fuera del filtro, no fue reejecutado ni se contabilizó como skip.68.794,6361ms totales; compilación63.430,1564ms dentro del presupuesto explícito de preparación120000ms, reglas10.003.436bytes.111módulos RAW,88lecturas,2PATCH de metadata y1SDKbusinesscommit. La repetición del mismo patch produjo PERMISSION_DENIED esperado sin duplicar negocio.

Log privado purchase-recovery-index-fixed-native.private.log y reporte ficticio purchase-native-runtime-hBco1l. Java/helper y mutex cerrados. No adversarias INDEX adicionales en esta corrida; las fronteras0..99 y rechazo100/01 se acreditan en Node43, no nativa. Quedan validación general y composición final; sin remotos ni datos reales. Los errores de setup60 anteriores se conservan por separado.

## Ensayo de volumen preparado para el freeze final

El test purchase-approved-direct-v3-volume.native.cjs ya no importa el builder ni recompone reglas desde una base. Exige SV_PURCHASE_RULES_FILE y SV_PURCHASE_RULES_SHA256, verifica la huella antes y después; utiliza SV_PURCHASE_SOURCE_ROOT y SV_PURCHASE_BACKEND_ROOT explícitos. La fixture existente soporta rawRoot; las huellas finales se cotejan con modulePaths RAW, no con rutas Git sustitutas. Usa el helper de Root con presupuesto de compilación120s y métricas, conserva I/O15s y timeout180s del test.

Se mantienen positivo de64records, diez negativos, rechazo65records antes deWire, replay y aserciones de cantidades/precios. La cifra anterior2779targets/915preconditions pertenece al ensayo histórico; el próximo deberá medir los resultados de los módulos actuales. No acredita4096exact ni pipeline emisor/proyector. Sólo node--check/diffcheck PASS del adaptador: no se generó fixture ni se ejecutó Java durante el turno de otro chat.

Comando previsto bajo mutex: Node22 --test test/purchase-approved-direct-v3-volume.native.cjs con RULES_FILE final-rules-v3-legacy-index-0-99.private.json, RULES_SHA256=2e0a650c559988d62aa14ee015cbc47e15214347e6ab9bd6a2a5993544fb5329, SOURCE_ROOT=C:/SisVentas/.local/compras-costos-firebase-20261204 y BACKEND_ROOT=C:/SisVentas/tmp/purchase-v3-current260-qa-20261205. Sin producción ni datos reales; esperar turno explícito de Root.

### Volumen: preparación y ejecución con relojes separados

Incremento test-only posterior0281: suite con before de130s para generación ficticia/arranque/PUTRules120s; cuerpo original de180s conserva positivo, diez negativos y rechazo65. after con limpieza condicional de app/db y finally de native, incluso si falla setup o inicialización posterior. Las métricas separan rulesCompileMs, offlineSetupMs, businessMs y totalMs; no se excluye la preparación del reporte. I/O15s y aserciones sin cambios. node--check/diffcheck PASS; no ejecución ni generación de fixture durante el turno Chrome ajeno. Los tiempos anteriores no se reinterpretan como evidencia de esta versión del arnés.

## Volumen final2e0a: resultado parcial, no puerta verde

Suite Root con arnés8b24, RAW260235 y SHA2e0a exacta:13tests/1suite,10PASS/1FAIL por timeout del cuerpo180s/2cancelados/0skip, exit1. El positivo64records/2779targets/915preconditions, todas las hojas exactas y replayDENY pasó; nueve adversarios pasaron incluyendo stock extra. La alteración de precio público fue cancelada en curso por terminar el padre; el rechazo65records no alcanzó a iniciarse. No se infieren esos dos resultados del ensayo antiguo. El límite4096exact sigue sin probarse.

Compilación46.821,9849ms, preparación offline49.211,5116ms, preCleanup229.218,2677ms y total229.743,568ms. SDKpositivo20.431,861ms; positivo completo con replay31.817,6539ms. approval665677B/private32115B/SDKpatch259253B/intent21888B. businessMs no quedó emitido porque el finally del cuerpo cancelado llegó después del reporte de after; no se inventa ese campo. La diferencia observada preCleanup-offline≈180006,76ms corresponde al agotamiento, no a un tiempo exitoso. Los módulos usados se registran con siete hashes RAW; no pipeline issuer/proyector.

Log privado purchase-final-2e0a-volume-native.private.log, métricas en sv-purchase-v3-volume-xx3oiX. Sesión62671 cerrada, Java y mutex liberados. No reintento automático ni plazo ampliado; Root decidirá pruebas individualizadas pendientes conservando este rojo. Sin fuente modificada durante corrida, sin remotos ni registros reales.

### Volumen: selector de cola preparado sin ejecución

SV_PURCHASE_VOLUME_SCOPE admite sólo full (por defecto) o tail2. Tail2 conserva el positivo completo64records con replay obligatorio, luego el mismo adversario de precio público y el rechazo65records antes deWire. Registra selection, omittedNegativeCases=9 y sus nombres; no omite el control ni modifica expectativas. ExactSHA2e0a,fixtureRAW,setup130/body180/cleanup30 sin cambios. No se ejecutó ni generó fixture; sintaxis/diff PASS. Un futuro verde de tail2 no convierte en verde el rojo original13 de la corrida anterior.

### Volumen: doce casos seriales independientes, candidato sin ejecución

El test-only posterior3fbde cambia la estructura a doce casos seriales: positivo64+replay con60s, cada uno de diez adversarios con30s y rechazo65antesWire con5s. Preparación130s/PUT120s, cleanup30s e I/O15s permanecen separados. No timeout agregado del cuerpo; cada caso recibe su propia cota explícita y registra tiempo/estado. Antes y después de cada caso se comparan SHA de reglas y siete módulos; cada prueba SDK resemilla estado y TTL fresco.

Sólo error.code exactamente PERMISSION_DENIED cuenta como rechazo de autorización en negativos y replay. Cualquier error inesperado o aborto marca poison y cierra SDK/app/emulador con una única promesa de cleanup. Los casos posteriores fallan antes de cualquier I/O y no se acreditan como PASS; after espera cleanup aun si falla setup. Se conservan todas las aserciones económicas, de stock, totalidad, ausencia de commits y límites64/65. Full es default; tail2 queda diagnóstico con nueve skips explícitos y métricas de omisión. Syntax/diff PASS, sin fixture generada ni Java. Requiere revisión estática y ejecución posterior; el rojo180 previo permanece intacto.

## Volumen final: doce casos independientes aprobados

Sobre JSON2e0a/10.003.436B y RAW260235, arnés serial60c831:12/12tests y1suite PASS,0fail/cancel/skip; selection full,0negativos omitidos. Positivo64records/2779targets/915preconditions exactos, replay con error.code PERMISSION_DENIED, diez adversarios con el mismo código y cero commits parciales, rechazo65antesWire. SHA de reglas y siete módulos se comprobaron antes/después de cada caso, sin cambios. No se prueba4096exact ni el pipeline completo de emisor/proyector con este ensayo de admisión.

Compilación45.024,7092ms; offline47.358,4006ms; negocio192.200,1643ms; total239.936,4638ms (TAP240.059,7751ms). SDKpositivo20.250,9708ms; control con replay28.225,3492ms dentro de60s. Cada adversario tomó10,715..23,156s dentro de30s; rechazo65tardó36,5095ms dentro de5s. Se conservan importes, precio público, stock, totalidad y las aserciones originales. No timeout se contabiliza como DENY. El rojo previo13/10PASS/timeout180/2cancel permanece evidencia de una estructura anterior, no se reetiqueta.

Log privado purchase-final-2e0a-volume-serial-native.private.log y métricas sv-purchase-v3-volume-R94H5B. Sesión38952 cerrada exit0, Java/helper y mutex cerrados. Sin remotos ni datos reales, Root recibió cierre completo. Pendiente validación general/composición final según coordinación.

## Arnés crossflow: migración aislada pendiente de ejecución

Puerta Root0666 detectó2551/2552: commercialBusy is not defined. El helper viejo extraía finishReceipt actual sin sus closures, esperaba comandos HTTP y un SDKpatch sólo de inventario; no representaba el contrato aprobado actual. No se corrige con stub exitoso ni tocando producto/Rules.

Hunk de pruebas: nuevo purchase-crossflow-receipt comparte f.state con OT/cobros/comisión y usa cliente Commercial real, Business.plan, Materializer y Projection.prepare reales; transporte y persistencia RAM explícitos, no prueba de autoridad Guard/Rules. La recepción observa request, único patchSDK de fuentes/resúmenes/recibo y proyección sólo metadata. ACK perdido se inyecta después del commit y antes de proyección; cliente resuelve mismo recibo/ID sin duplicar. Captura vieja genera rechazo terminal sin segundo efecto. Crossflow conserva cantidad recibida, costo presupuestado/histórico, stock reservado/ajeno, retorno/custodia, pagos, gasto de comisión67,5, dueño y ausencia de caja; cambia únicamente la expectativa obsoleta SDKinventory-only por subpatch inventario y metadata legítima. Rama lost=true ahora cubre también ACK de recepción.

Archivos: test/helpers/purchase-crossflow-receipt.cjs nuevo, test/helpers/commercial-backend-crossflow.cjs y test/commercial-backend-crossflow.test.cjs. Los dos existentes eran byteidénticos Root antes del cambio. Tres node--check/diffcheck PASS; no funcional, Java ni Chrome durante gate. Requiere focal posterior en Root con sus módulos actuales (no existentes en esta copia de Rules); no afirmar PASS por sintaxis. Modelo/Guard/Rules/Root intactos.

## Siete pruebas de guardado/RTDB: hunk actual sin ejecución

Gate1512..1518 compartía guard inicial por SVPurchaseSourceSnapshot ausente en VM. El arnés nuevo carga Snapshot real y la función actual de guardado con detail de lista observable. Los casos1/3/4/5 son unitarios de normalización/CAS con transporte RAM; campos arbitrarios enabled/fee/label sirven sólo para comprobar false/0/texto/orden, no pasan por DTO ni se acreditan como emisor. Se conserva ausencia de overwrite/conflicto y bloqueo por sesión/confirmación. Cada draft exitoso refresca una lista: dos guardados implican2draftWrites/2detailReads, no la antigua expectativa0lecturas.

Caso2 usa Flow real Business/Materializer/Wire/Projection sobre estado compartido. Dos guardados/aplicaciones implican2draftWrites+2commits comerciales y4refreshes de lista (draft/aplicación), sin cambios ni patches sobre ventas/inventario. El stub CAS sólo deriva resúmenes/Graph con modelos reales antes de la aplicación; no es prueba de Rules. No se declara perfil cuantificado de lecturas internas del modelo, sólo las del host detail restringidas a lista.

Caso6 conserva RETOMA positiva, pero explícitamente recover-journal, no desde Guardar: histórico stock sin venta/sources, idL-stamp, filas/pasos vacíos omitidos por RTDB, extras1; archivo RAW idéntico, precio/qty/stamp anteriores conservados,0patches ventas/inventario, replay mismoID/input sin efecto adicional. Se detectó gap real de modelos: exigían una venta y arrays presentes. Chat A entregó fixnarrow fd89159dfb374cbec9007ce55d004e07b7a2bfd5, aún sólo sintaxis, que Root debe integrar. No se modifica el oráculo a rechazo para forzar verde. Caso7 ventaS sin pasos exige409/0commits/pending intacto.

Sólo test/preparation-save-rtdb-shape.test.cjs y docs en este hunk. node--check/diffcheck PASS; sin funcional, Java ni Chrome durante gate. Requiere módulos actuales Root y fix A; no producto/Rules modificados desde este chat.

## Último reensayo: dos casos nuevos preparados sin ejecutar

Nuevo test/purchase-v3-provider-url-stock-recovery.native.cjs: una suite serial, before130/H.openEmulator compartido (una compilación), after30 y dos casos120s. Exige RULES_FILE+SHA explícito, ROOTsource y BACKEND_ROOT. Preparado para snapshot Root7c692473e0cf04a679804f8c390924960f71c4caaba03cc24f944d0d64e7be84/10012106B y RAWnuevo purchase-v3-final260-qa-20261205, sin reemplazar2e0a/RAWprevios.

Caso1 recorre local save-materials→confirm y exterior apply-costs→confirm (el guardado de decisiones no admite listas que ya tienen simulador). Link capturado distinto de catálogo actual, selección local desde proveedor anterior, request sin URL cliente. Verifica URL en fuente orden, snapshot compraConfirmacion/ordenes/items (hoja nueva) y mirror sólo proveedorUrl, además precio público/qty/subtotal/IVA/total/dueño y stock2general/1reservado/1enCompra. Dos SDK por fase, sin HTTP del botón; pipeline real de H, no UI ni nueva prueba Manual3.

Caso2: stock histórico sin ventas, journal RAW con rows/steps ausentes;1LIST y ningún target de venta/inventario, snapshot e ID/fecha histórica preservados, archivo RAW idéntico y recuperadoEn servidor. BeforeSDK intenta SIDE archive desconocido y exige PERMISSION_DENIED, con original/stock/receipt/pending intactos; luego commit canónico/proyección PASS y replay exacto DENY. Compartir emulador implica tres seeds de datos y una compilación, no tres compilaciones. Syntax/diff PASS únicamente; no fixture/Java durante turno de Gastos. Requiere review/ACK Root antes de ejecutar, no se declara verde.

## Reensayo final7c: URLs aprobadas, stock rechazado sin efectos

Rules7c692473e0cf04a679804f8c390924960f71c4caaba03cc24f944d0d64e7be84/10012106B y RAWfinal260, Native2casos512ad:1PASS/1FAIL,0cancel/skip,total67.261,6972ms; una compilación57.007,8674ms. El casoURL completó local save-materials/confirm y exterior apply-costs/confirm:2SDK y4PATCHmetadata por fase,107RAWmódulos cada una. Se probaron enlace capturado distinto de catálogo, hoja snapshot nueva y mirror, valores comerciales e inventario previstos.

Stock: emisor aprobó y ataque SIDE desconocido fue rechazado con original intacto; el patch original también recibió PERMISSION_DENIED,0SDKbusiness,1metadataPATCH,42lecturas,110RAWmódulos. No alcanzó replay ni finalización. Captura ficticia purchase-sdk-fictional-failure-HxFkRm/capture.fictional.json; log purchase-final-7c-provider-url-stock-native.private.log. Sesión6961 cerrada, Java/mutex cerrados.

Diagnóstico estático de75proofs sobre la captura:74PASS y un target fallido exacto, slot2 compras_resumen/listas_materiales/L/aplicacionExteriorPendiente true→ausente. El resumen serializa el diario como booleano; las hojas del original/archivo y preconditions/record pasan esa evaluación. Falta una spec summaryOnly/delete/oldtrue como recepcionPendiente de orden, nunca grant al objeto original. Propuesta enviada Root, no aplicada todavía, sin atribuir verde nativo al diagnóstico. Sin remotos ni datos reales.

## Marcador del resumen de stock: hunk acotado, pendiente de nativa

Tras7c se agrega exactamente una spec listas_materiales/aplicacionExteriorPendiente con summaryOnly:true,mode:delete,closedType:false,oldGuard:data.val()===true. Sólo resumen booleano true→ausente con el gate escalar/capacidad exacta ya existente; no .write del contenedor, no campo fuente con objeto ni cancelación añadida sin evidencia. AplicacionExteriorId ya estaba en LIST_HEAD y su target pasó el diagnóstico, por lo que no se amplía.

Dos pruebas nuevas de rutas/matriz y cinco previas de closed paths:7/7PASS,0skip,495,0052ms; dos node--check y diffcheck PASS. Matriz100 combinaciones de oldtrue/false/null/objeto, newausente/booleano/objeto/texto y recibo fresco/no fresco; sólo oldtrue/newausente/fresh permite. La captura HxFkRm slot2 se contrastó con el nuevo patrón y la preimagen realtrue. Es prueba estática, no75proofs de un JSON nuevo ni aceptación nativa. No se generó archivo de reglas: Root debe aplicar el hunk sobre7c, conservando su proveedorUrl de snapshot que no está en la base de esta copia, y escribir nuevoSHA sin sobrescribir7c. Mutex liberado,0Java/remotos/datos reales.

## Recuperación stock final5e48: nativa aprobada

Reglas nuevas5e48f521a4a086794d823ec8652c26fab76fb2bf3435dc62f73c8adb2aa4bd8c/10.021.638B, RAWfinal260235, test512 filtrado stock-only historical RAW journal:1test/1suite PASS,0fail/cancel/skip según Node22; URL quedó fuera del filtro, no se reejecutó ni contabilizó como skip. Caso5.185,3103ms, compilación57.222,4846ms, total63.791,324ms.110RAWmódulos,71GET,2PATCHmetadata y1SDKbusiness.

Se acreditó rechazo explícito PERMISSION_DENIED de SIDE archive desconocido antes del commit con original/stock/recibo/pending intactos, luego commit/proyección canónicos y replay exacto PERMISSION_DENIED sin duplicados.1record LIST,0targets de ventas/inventario y RAW de ambos intactos; archivo del diario exactamente igual al original persistido, id/fecha aplicada histórica conservados y recuperadoEn servidor. SHA de reglas se verificó antes y después. Log privado purchase-final-5e48-stock-recovery-native.private.log y reporte purchase-native-runtime-QcayzB. Sesión76648 cerrada exit0, Java/mutex cerrados.

El rojo anterior7c1PASS/1FAIL se conserva; URL local/exterior4SDK PASS corresponde a7c y no se atribuye a este recheck filtrado5e48. Node7 del hunk de marcador también es evidencia separada. Sin Hosting/Rulesremotas/backend ni datos reales modificados por este chat. Root recibió cierre para QA2/demo e integración.

## Dictamen de activación: revisión de sólo lectura, sin corte ejecutado

Revisado Rootf68f17af, código y preflight privado1796497376875: producción260/Rules8c0b, protocolo ausente, pending0/active ausente, Graphconfigschema2writer1ready, Pages/Accounts y tres coberturas operacionales listas. El NULL de sv_sale_delete_relations/coverage es ruta incorrecta; la requerida es sv_sale_delete_relations/v1/coverage. No demuestra falta de índice ni obliga a migración. Pendiente cotejo correcto de metadata: Graph.validateCoverage y Graph.validateConfig; financiero embebido Graph/v1/financial/v1/coverage con Financial.validateCoverage aunque el financiero independiente esté deshabilitado; cada cobertura Pages/Accounts con su propia generación, y conteos sales/payments coherentes. No exigir igualdad entre generación Pages y Accounts, que son distintas por diseño.

No dar GO a Compras remotas todavía: Root identificó EventContract que omite joint-split/materialize-split/recover-journal frente a17kinds de Rules. C tiene corrección finita asignada; misma hoja ya incluida en52deltas, recalcular manifiesto/hash/RAW/imagen sin inventar53. Falta boot real de imagen candidata con flags activos, cotejo de servicio/secretos/env/tags/pago e856 sobre260 y entrega Google OIDC real para el trigger de requests y el dispatcher changes. Native H.commit no acredita Eventarc/Google. Conservar un solo consumidor de changes; crear requests→approval, no segundo trigger comercial sobre changes. Verificar audiencia literalmente contra pushConfig OIDC (incluye path si configurado así), caller/instance/source y respuesta efectiva, no sóloHTTP200.

Migración mínima: inicializar sv_purchase_protocol/config schema1/approvalSchema2/readyfalse y habilitar sólo al final. Los demás namespaces nacen por operación; no crear árboles vacíos artificiales. No hay requisito demostrado de reconstruir todo Graph/Pages/Accounts ni reescribir ventas/stock/precios/historia. Resúmenes se contrastan por registro con Operational.summary; discrepancias/legacy desconocidos requieren revisión o reparación puntual, nunca recorte silencioso. Alcance de admisión comercial admin-only con módulos y acción existentes, rol/revisión/reset frescos; no ampliar a administrativo para publicar.

Orden propuesto, pendiente ejecución exclusiva Root:
1. Snapshot fresco y comparación de reglas/imagen/config/triggers/subscripciones, cobertura válida, guard idle, pendientes vacíos y tres readytrue; conservar valores previos.
2. Imagen derivada de260 verificada y preview0% con receptor/issuer/dispatcher habilitables, historial/financiero independiente/Dashboard sin activar; protocolo todavíafalse, bootstrap/closure y contrato de los17kinds acreditados.
3. Pausar admisión HTTP mediante mecanismo existente y SDK mediante sdkAdmissionPaused, más protocol.readyfalse; mantener receptores antes de la pausa y no readonlyglobal que impida drenar. Protocolo false por sí solo NO pausa joint/list-edit/stock-create.
4. Con pendientes drenados, aplicar exactamente candidata5e48 y verificar contenido canónico/readback además del SHA del archivo; bootstrap protocolo off. Activar backend compatible y trigger nuevo de requests, conservar changes único con dispatcher; cotejar OIDC real.
5. Probes técnicos acotados sin fuentes comerciales, firma/recepción/metadata/resultado verificables; preparar recuperación del mismoID si la entrega única falla. No generar compras reales como smoke ni borrar pending/poner readytrue manual.
6. Sólo entonces habilitar protocolo y liberar pausas; Hosting al final con nueva versión y cache-bust de TODOS los activos cambiados. No publicar interfaz Compras aislada sobre260/8c0b: su SDK/watchers/acciones nuevos dependen de esas Rules y del servicio nuevo.

Reversión: antes del primer commit nuevo sobre fuentes, puede restituirse el conjunto de snapshots previos con verificación. Después, rollback de admisión (protocolofalse+SDKpause) y recuperación hacia adelante: mantener backend/Rules nuevos y procesos activos hasta outbox vacío y tres readytrue. No apagar PURCHASE_COMMERCIAL_WRITES_ENABLED ni volver al receptor joint mientras queden intenciones schema3. Incluso vacía la outbox, splitBase/splitManifest/purchaseProjectionOperationId y otros formatos nuevos requieren revisión de compatibilidad antes de volver260/8c0b; no prometer rollback de datos ni restaurar fuentes históricas. Preview53921/mutex y8765/8766 preservados. Ninguna mutación remota, Java ni Chrome desde esta revisión.

## Progreso puntual entre administradores — 05/12/2026

Cambio deliberado de lectura de metadata: conservar permiso previo OR administrador vigente con módulos balancecompra/ordenes/detalle y corregirCosto, revisión válida, acceso/reset vigente e intención durable de esquema/kind coherentes. Sólo sv_purchase_pending/$op true o ausente; no colección, privados, otros resultados ni escrituras. No condiciona lectura a ready/lease para permitir observar proyección pendiente. Helper nuevo y dos líneas del builder; Root debe aplicar sólo hunk para conservar SnapshotURL.

Node purchase-pending-progress-read-rules: 3/3 PASS, 0 skip; identidad, claves reservadas con intención coherente, metadata malformada y preservación exacta de las otras reglas. Syntax y diff check PASS. Native enfocada preparada con dos administradores/listeners true→null y negativos, un compile: NO ejecutada; espera nuevo JSON/SHA y ACK de Root. Ningún remoto ni datos reales modificados.

## Progreso Admin A/B: nativa final — 05/12/2026

Rules Root14a02b757ab03f4cfd6b48436f2a45dfcc7ecbec59f13768af036f909161868f (10023732 bytes), archivo privado final-rules-v3-admin-progress.private.json. Una corrida nativa: 3/3 tests, 1 suite, 0 fail/cancel/skip, total54321.2902ms. Listeners A/B true→null para cinco schema/kind, con lease activa/readinessfalse. Privados/colección/intent/Graph y cuatro escrituras DENY; perfiles/reset/permisos/revisión/metadata inválidos DENY. Sin métrica compileMs separada (no inferirla). Log privado purchase-admin-progress-native.private.log; sesión52193 colectada exit0, Java after cerrado y mutex dispuesto. Ningún remoto/dato real modificado.

Compatibilidad antigua: detectar rutas legacy vigentes NO demuestra corrupción ni nueva regresión. No se reprodujo un caso que supere Pause OLD+NEW, SplitBarriers y protección de evidencia; no se justifica retiro global de ventas/inventario o paralizar cobros/comisiones. Cualquier retiro adicional exige contraejemplo específico y pruebas; no se implementó. Coexistencia conservada deliberadamente, sin afirmar que el cliente anterior esté expulsado.

## Invariante enCompra del escritor anterior — candidato 05/12/2026

Contraejemplo informado por Root/Empleado2: manual vieja capturada2, edición V3 deja4 y proyección termina; guardado viejo3 suma delta1 y deja5. Helper purchase-en-compra-legacy-invariant-rules se instala antes de grants S3: AND a cada write anterior de registro inventario y espejo, si approvalSchema2 exige conservar existencia/valor escalar enCompra salvo autoridad de servicio ya admitida por regla anterior. No OR de autoridad nueva; ancestros deben cerrados. Cubre parent-set/delete y leaves; no depende validate al borrar ni intent persistido. Cambios general/reservado sin tocar contador quedan sujetos a reglas existentes. Guard servidor antiguo lo corrige otro chat: excepción svLaborService no sustituye ese fix.

Node3/3 PASS, syntax/diffPASS. No JSON generado, no emulador ni remoto ejecutado para este candidato. Falta composición Root preservando SnapshotURL y nativa SDK/servicio antes de acreditar solución.

### Ajuste legítimo: enCompra ausente equivale a cero

Por contrato OT/Recuento, el guard legacy ahora permite sólo números exactamente iguales O ambos valores ausentes/number0. Ausente→0 y 0→ausente no cambian magnitud; 3→3 pasa; 4→5 y ausente→1 siguen rechazados. Strings/false/objetos incluso idénticos no pasan. RTDB null elimina la hoja y por tanto es ausencia, no puede distinguirse como un valor null persistido. AND a autoridad anterior y excepción de servicio permanecen; S3 se instala después. 4/4 Node PASS, syntax/diffPASS; ningún JSON/emulador/remoto generado.

## Contador final: nativa SDK nuevo/antiguo y devolución OT — 05/12/2026

Reglas Root67918c24ddb671ef0ecc0e664206459f0d1489610e6200a8bc16001da021c54e,10026767 bytes; RAW publish-final26054deltas. Native2tests/1suite/3oráculosPASS,0fail/cancel/skip; total63625.6372ms/compile58756.1422ms. Caso1 manualV3realIssuer→SDK→Projection dejaenCompra4;106RAWmods,105GET2metadataPATCH1SDKbusiness. ViejoSDK4→5fuente+mirror ySETregistrocompletoDENY typedPERMISSION_DENIED; sisventasRAWintacto.

Caso2 browserAPIpública receiveOTReturns completa con OperationalWrites+SDKreal (no Authservice): enCompraausente→0, general0→1/reservado1→0, asignaciónliberado1, reciboenReserva1→0/recibidas0→1, totalfísicoconservado.0requests/HTTPapp/externos,0PATCHservidor. No equivale al clic/end-to-end del formularioOT. Sesión46479colectadaexit0,Javaaftercerrado y mutexdispuesto;logprivado purchase-en-compra-compat-native.private.log. No cambiosfuente/remoto/datosrealesdurantecorrida.

## Primera escritura antigua de orden — candidato 05/12/2026

Para no dejar orden huérfana cuando el contador antiguo es rechazado, helper purchase-order-legacy-admission-rules aplica AND a writes anteriores de órdenes y su espejo: approvalSchema distinto2 O servicio con autoridad anterior. Se instala antes de S3; no grant nuevo, no órdenes_trabajo/inventario/pagos ni validadores alterados. Ancestros deben cerrados. Node2 nuevos +4 contador=6/6 PASS163ms, syntax/diffPASS. Native existente ampliada para negar alta vieja antes del paso stock y status fuente+mirror atómico; NO ejecutada con este cambio, el verde67918 pertenece al contador anterior. Sin JSON/Java/remoto nuevos; Root compone y coordina siguiente focal.

## Excepción interna acotada por UID — candidato 05/12/2026

Auditoría RAW54 con Empleado2: Store usa uid del usuario +svLaborService en mode:user (incluye Gateway antiguo); command/server usan uid reservado sv-labor-service. Helpers contador/orden ahora exigen AMBOS svLaborService=true y uid reservado para excepción al AND anterior. No cambian grants base, tipos o ramas S3. Commands reales OT/OfficeStock/reversión custodia mode:user conservan enCompra y no escriben órdenes de compra, por lo que comparador igual/ausente-cero mantiene su carril. purchase-order-delete mode:user existe en checkout, pero no está conectado por index RAW260/candidato; no generalizar compatibilidad de todas imágenes históricas.

Node6/6 PASS154ms: token servicio con UIDreal DENY en cambio contador/órdenes, UIDreservado sin claimDENY, interno correcto permite sólo autoridad anterior (oldgrantfalse continúaDENY), usuario que conserva contadorPASS. No JSON/Java/remoto, pendiente composición/nativa nuevas; verde67918 previo NO acredita esta modificación.

## Final239: contador, primera orden y Store usuario con lease real — 05/12/2026

Native2/2tests1suitePASS,0fail/cancel/skip sobre Rulesbcbdc50271fb2212001982deff5a60dab82d458ec7ba6bca81025e0a313f3e9c,10027171B y RAWpublish-final23954deltas. Total60018.8979ms/compile54914.2341ms; casos1882.093 y1717.1259ms.

ManualV3issuer→SDK→projection deja4. Primeraaltaantigua/statusfuente+mirror/contador4→5/SETcompletoDENY. Guard/StoreREALES mode:user legacy-compare tomaronlease eintentaronPATCHcon5; oráculo confirma PATCHintentado y SV_LABOR_COMMIT_UNCONFIRMED/status409, sisventasRAWintacto.109RAWmods109GET3PATCH(2éxito+1intentadorechazado),1SDKbusiness. No se contó rechazo preflight como éxito. OTAPIrealbrowserSDKausente→0, devolución física/alloc/receipt correctos,totalconservado,0requests/HTTP; alcance API, noformularioOTend-to-end.

Sesión9487colectadaexit0,Javaaftercerrado/mutexfinallydispuesto; logprivado purchase-en-compra-final239-native.private.log. Fuentes congeladas durante corrida, ningún remoto/dato real. Root informado para único corte; no despliegue de este chat.
