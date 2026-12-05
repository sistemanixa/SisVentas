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

## Composición final pendiente de último ensayo nativo

El RAW final se recompuso sobre los 189 JS efectivos de backend 260, con 235 JS candidatos y 52 cambios, preservando `payment-commands.js` con SHA `e8566eb26bed15fed300d22559c179f70e58db6d98ec2b27223f7192b4a7abd9`. No hay fallback a Git de módulos no incluidos.

Rules finales privadas: SHA `7c692473e0cf04a679804f8c390924960f71c4caaba03cc24f944d0d64e7be84`, **10.012.106 bytes**, margen **473.654 bytes**. Conservan la base 8c0b y el filtro de servicio final. El único permiso nuevo respecto de 2e0a es la hoja tipada de URL del ítem de orden dentro del snapshot de confirmación; no se abrió un árbol. Los JSON y RAW son artefactos privados locales, no deploys.

La evidencia nativa anterior de preparación local/exterior, split, recuperación, identidad manual, PDF y volumen sigue separada según su SHA. El volumen serial final 2e0a aprobó 12/12, incluidos 64 registros/2.779 targets/915 precondiciones, diez rechazos tipados y veto de 65 registros; el agregado anterior que agotó 180 segundos se conserva rojo. No se acredita el límite positivo exacto de 4.096 hojas.

Siguiente paso: ensayo nativo de URLs/confirmación y recuperación de stock con estos bytes finales; luego abrir, inspeccionar y entregar el launcher de escenarios ficticios. PDF de ejemplo usa una respuesta de lectura simulada claramente identificada: no acredita extracción de IA general. Hasta completar eso, no anunciar el entorno como listo para el titular.
