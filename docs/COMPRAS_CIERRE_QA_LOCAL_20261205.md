# Cierre local de Compras · 05/12/2026

Compras sigue como candidata local, sin publicación ni activación. Producción conserva Hosting 3.23.8, backend 260 y Rules 8c0b. No se tocaron datos comerciales reales ni las ventanas 8765/8766.

## Puerta general y recontroles

La puerta oficial sobre `0666feaebd99fe98847219e1b2939051d66da98a`, con `-TestConcurrency 1`, completó sus seis lotes: **13.471 tests, 13.271 PASS, 44 FAIL, 151 SKIP y 5 CANCEL**. No es una puerta verde. HEAD y estado versionado se conservaron; los hashes de 91 fuentes activas y helpers quedaron iguales. Dos intentos previos se bloquearon antes de iniciar tests al leer históricos; se conservan separados y no se cuentan como corridas de la puerta.

Se revisaron los 19 archivos que contienen esos 49 resultados fallidos/cancelados. Los recontroles posteriores de los grupos afectados aprobaron:

| Grupo | Resultado | Alcance |
| --- | --- | --- |
| Auditoría, costos y recuperación de stock | 33/33 | Planner, materializador y proyección reales con transporte RAM; no prueba Rules |
| URLs, generación, Docker e Historial | 26/26 | Incluye Chrome 390/1280 para Historial y cierre de imports locales |
| Interfaz de auditoría, eliminación, demanda, intercalado y enlaces | 36/36 | Ningún caso cancelado; negativos con efecto cero y reintentos sin duplicación |
| Conjunto focal integrado de modelos y fixtures corregidos | 80/80 | Repite los fallos corregidos en el checkout compuesto |
| Modelos y generadores afectados | 83 PASS, 1 SKIP condicional | Forma material/legado, decisiones, generación, admisión y materialización |

Los grupos se solapan: no sumar sus resultados como pruebas distintas. No se volvió a presentar la puerta completa original como verde. Las migraciones de fixtures sustituyen las antiguas escrituras parciales por el protocolo atómico actual; conservan costos, stock, PVP, comisiones y rechazos de concurrencia. Los extractores afectados por CRLF se normalizan solamente en pruebas. Los tests de intercalado ahora propagan el rechazo anterior a la barrera en vez de quedarse pendientes. Los dobles de contexto incluyen Auth y EventTarget completos, sin agregar fallbacks a producción.

## Correcciones funcionales verificadas en Node

- Las decisiones de material derivan el enlace del proveedor de la oferta capturada de esa lista; no aceptan una URL libre del cliente. Sin cambio de proveedor conservan el string histórico exacto, y una forma no admitida exige revisión. Las órdenes locales y exteriores vinculadas conservan esa referencia. La presentación de extras puede consultar su oferta para mostrar/exportar; no inventa una URL histórica persistida.
- La recuperación de aplicación exterior de stock sin venta admite la omisión RTDB de arrays realmente vacíos bajo ese contrato concreto. Archiva el diario RAW exacto y modifica sólo la lista, sin volver a aplicar costos, ventas ni inventario. Ventas vinculadas sin pasos, null explícito y formas ajenas siguen rechazados.
- Docker incluye las siete dependencias locales alcanzables que faltaban. El control de imports quedó cerrado; no se construyó ni publicó una imagen remota.

## Composición final y ensayo nativo

El RAW final se recompuso sobre los 189 JS efectivos de backend 260, con 235 JS candidatos y 52 cambios, preservando `payment-commands.js` con SHA `e8566eb26bed15fed300d22559c179f70e58db6d98ec2b27223f7192b4a7abd9`. No hay fallback a Git de módulos no incluidos.

Rules finales privadas: SHA `5e48f521a4a086794d823ec8652c26fab76fb2bf3435dc62f73c8adb2aa4bd8c`, **10.021.638 bytes**, margen **464.122 bytes**. Conservan la base 8c0b y el filtro de servicio final. Respecto de 2e0a agregan la hoja tipada de URL del ítem de orden dentro del snapshot de confirmación y la eliminación estricta del marcador booleano de aplicación pendiente del resumen de lista (sólo true→ausente). No hay permiso de árbol, alta o modificación de ese marcador. Los JSON y RAW son artefactos privados locales, no deploys.

Ensayo nativo final: URL local y exterior aprobadas con cuatro commits SDK/proyecciones sobre 7c6924, incluidos orden fuente, snapshot de confirmación y espejo. La recuperación de stock aprobó un caso seleccionado sobre 5e48: un único commit, un registro de lista, archivo RAW exacto y cero cambios de ventas/inventario; campo lateral desconocido y replay rechazados con PERMISSION_DENIED. Compilación 57.222 ms, total 63.791 ms, 110 módulos RAW. El primer rechazo sobre 7c por marcador del resumen omitido se conserva separado; no se acredita allí recuperación ni replay. El caso URL no se repitió en el recontrol filtrado de stock.

La evidencia nativa anterior de preparación local/exterior, split, recuperación, identidad manual, PDF y volumen sigue separada según su SHA. El volumen serial final 2e0a aprobó 12/12, incluidos 64 registros/2.779 targets/915 precondiciones, diez rechazos tipados y veto de 65 registros; el agregado anterior que agotó 180 segundos se conserva rojo. No se acredita el límite positivo exacto de 4.096 hojas.

## Entorno listo para prueba local ficticia

El launcher final quedó abierto sobre `fab52f85d09301b64f9f3aa79653f1490795e4d6`, RAW final260 y Rules 5e48. La comprobación adjunta aprobó 1280 y 390: navegación por Ventas ficticias, Balance, Órdenes y preparación local; fuente WOFF2 e iconos reales; descarga del PDF con el mismo SHA en ambos tamaños; cero escrituras HTTP/WebSocket, solicitudes externas o errores de página. Se inspeccionaron las cuatro capturas de Balance/preparación: cabeceras opacas, controles legibles y footer móvil sin superposición. El banner identifica datos ficticios y lectura de ejemplo sin IA.

Root abrió una ventana nueva de Chrome, navegó a la instancia persistente, la recargó efectivamente y comprobó Órdenes con sus dos registros ficticios. Se dejó abierta; la ventana de producción y 8765/8766 permanecieron intactas. URL, PID, sesión de comando y puerto del emulador se guardan sólo en el estado privado local del preview; son efímeros y no sirven como dirección de otro equipo. El proceso mantiene el mutex para impedir reseeds o pruebas pesadas concurrentes mientras el titular lo usa. Se cierra con `stop` por stdin y espera el cierre de UI y emulador antes de salir.

La primera comprobación roja del launcher se conserva (timeout de cierre que ocultó el error anterior). La siguiente acreditó arranque y cierre completos; sus fallos de selectores del arnés se diagnosticaron sin cambiar el producto. La revisión adjunta final aprobó ambos tamaños sobre la misma instancia sin nuevas escrituras. No se vuelve a presentar ninguno de los intentos fallidos como PASS.

PDF de ejemplo usa una respuesta de lectura simulada claramente identificada: no acredita extracción de IA general. El entorno está listo para probar Compras con datos ficticios. Esto no habilita producción ni equivale a publicar Hosting, backend o Rules.
