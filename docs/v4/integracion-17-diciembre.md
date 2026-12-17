# SisVentas V4 · Integración local del 17/12/2026

## Primer corte técnico

Desde ae8db181 hasta 5bf473cc se integraron 21 cambios locales en la rama codex/v4-limpieza-02. No se modificaron datos de producción, despliegues, reglas reales ni la vista del puerto 8080. Los ensayos técnicos usan documentos ficticios.

| Fase | Responsables | Evidencia de integración | Pendiente para aceptar |
|---|---|---|---|
| 1. Inventario y arquitectura | Arquitectura y coordinación | Ruta de impacto de eliminación incluida en V4_SERVER_ACTIONS.json, contrastada con router y consumidor | Actualizar las 183 operaciones y los procesos de fondo por módulo |
| 2. Recepción | Arquitectura y Seguridad | a30c1f43, 1dc30b86 y be39f49c. El origen, la revisión y el comprobante se verifican también al recuperar. Ensayos de concurrencia y persistencia local | Autorización y compromiso indivisible de la operación y sus proyecciones en el transporte elegido |
| 3. Stock, Compras, Exterior, Ventas y OT | Integración, Arquitectura y Seguridad | 691bdc2b, b6fcaf0b, 307a9638 y 5bf473cc. Entrega y reversión neta en emulador acotado. Recuentos por producto con referencia persistida. Filtros, PDF y revisiones de Exterior | Rendición completa con varias líneas en el mismo transporte. Anulación, oferta y recuperación sin pérdida sobre el almacenamiento definitivo |
| 4. Clientes, Presupuestos, Productos y Catálogo | Frontend e Integración | 2195d4f1, 64bbb6d1 y f514f4af. Cambios de proveedor sin retocar precios. Ventas con documentos compartidos. Regreso al original, rechazo de cobro concurrente y lectura tras rechazo | Validación de identidad por ciclo entre versiones. Bloquear bajas con relaciones complejas sin respaldo completo y autoridad demostrada |
| 5. Finanzas | Backend, QA y Seguridad | 6dc85d2c, 5fb47ea0, 691bdc2b y d4dc05b4. Centavos, períodos, recibos, comisiones, separación de titular y reintentos | Reglas de día y perfil en Caja. Cobros efectivos vinculados y conciliación de períodos con los demás módulos |
| 6. Servicios y administración | QA y Frontend | 0a0eca9f, 1b92909a, 870a1d81 y 307a9638. Borrados de Agenda y Comunicados, sesión en Chat, avisos, Garantías, Equipos y Relevamientos | Comprobar permisos de cada formulario, informes, soporte e integraciones externas |
| 7. Limpieza y rendimiento | Backend y coordinación | c8be06fa. Seis dependencias revisadas sobre 108 del paquete aislado. Generación de Compras desde 38 fuentes. Se conservan las barreras frescas entre fases | Cotejar fuentes finales, retirar dependencias residuales sólo con pruebas de sus consumidores y medir tiempos reales |
| 8. Aceptación | Integración y QA | En be39f49c pasó el recorrido de ida y vuelta en navegador con datos ficticios en 390 y 1280. Un pago concurrente rechazó el segundo retorno. El saldo visible motivó la corrección f514f4af | Prueba integrada con versión definitiva, sesión real autorizada, pérdida de conectividad, respaldo, restauración y migración |

## Condiciones que siguen vigentes

- Los resultados de distintas rondas se superponen. No sumar los casos dirigidos al total de regresión.
- Los permisos del emulador de referencia 17becd45 no cubren las ramas de historial y dependencias financieras en los lotes ensayados. No extrapolar a la base original ni ampliar permisos para hacer pasar pruebas.
- El comando de conversión de una sola operación y el proveedor de Compras probado con SQLite son experimentales. No se habilitan por la existencia de estas pruebas.
- La prueba autorizada de uso real queda reservada al titular y al auditor. Antes de empezar, comprobar referencias activas por clave exacta y descartar operaciones pendientes. Registrar desde la confirmación hasta la ficha utilizable, sin incluir datos comerciales en las trazas. Verificar un único vínculo, número e historial, y el estado del presupuesto original al volver. Ante incertidumbre consultar el mismo intento antes de repetir.

## Segundo corte técnico

La ronda parte de ae8db181 en la rama local codex/v4-limpieza-02. Se preservaron el trabajo de V3, las instancias del titular, los permisos y la base original. El [seguimiento de los 61 casos](casos-17-diciembre.md) distingue los 27 prioritarios y la evidencia que sigue faltando. Tener una revisión asociada no da por aceptado un caso.

| Fase | Evidencia adicional | Qué falta |
|---|---|---|
| 1. Inventario | 183 operaciones en 45 módulos, 16 complementos. Procesos forma parte del Actualizador de precios. El filtro de tareas de Agenda es local. | Confirmar consumidores externos antes de retirar la política de Tareas. Las clasificaciones del inventario no sustituyen la aceptación de las 114 entradas pendientes. |
| 2. Recepción | El lote de Compras y sus controles de origen se probaron en procesos locales con reinicio y pérdida del acuse. | Acreditar una escritura indivisible en Firebase con originales, proyecciones, autoridad y custodia. Mantener los pilotos apagados. |
| 3. Comercial, Stock y OT | Conversión y retorno identificados por ciclo. Reutilización de la clave de venta, rechazo de una ficha previa y lectura de acuses. Lotes de Exterior condicionados a las órdenes originales. | Acreditar ausencia de una orden al confirmar el descarte. Rendición de varias líneas, reversión neta de entrega, concurrencia y persistencia remota. |
| 4. Clientes y eliminación | Revisión 4aaaecd0. Un domicilio, ficha principal sin domicilio y grupo completo tienen efectos distintos. SQLite local conservó los originales ante interrupciones y recuperó el resultado tras perder la respuesta. | El plan interno exige respaldo y rechaza vínculos comerciales o compartidos que no pueda aislar. Faltan proveedor, restauración externa, lectores del grupo sin domicilio y derivados. No habilitar la eliminación desde la vista previa. |
| 5. Finanzas | Dos operadores, doble clic y último centavo en Cuenta y Cobranzas. Un único pago y rechazo al otro operador. Adelanto y gasto de empresa conservan el período. Caja en emulador local pasó 31 pruebas. | Comprobar el acceso efectivo al día. Una vista personal filtrada no acredita aislamiento de filas si Tesorería o Gastos permiten leer el día. Verificar los flujos fiscales sin emitir comprobantes reales. |
| 6. Servicios y administración | Agenda en emulador comprobó la baja con caché fría. Equipos con serie y dos fotos pasó de tres confirmaciones a una. En prueba local el cuerpo de recuperación de la ficha ocupó 4.321.849 bytes. | Pruebas con dispositivos y sesión autorizados. Confirmar el costo de recuperar fichas grandes y la revocación efectiva de notificaciones. El límite de 16 MiB se aplica sólo al lector de alta de Equipos. |
| 7. Limpieza y rendimiento | Se retiraron cinco dependencias del paquete web y se unificó la cotización. No se alteraron los comprobantes históricos. | Medir tiempo hasta que el usuario puede operar en una ficha real. La concurrencia de consultas en memoria no prueba una mejora de red. |
| 8. Aceptación | Chrome local a 390 y 1280 con datos ficticios. Tres conversiones y dos retornos con cinco identificadores de operación. En otro recorrido se cobró una venta de 242, se recargó con saldo cero y se rechazó volver a presupuesto sin escritura comercial. | Validación final sobre una sola revisión, pruebas reales autorizadas, recuperación, copia previa y despliegue coordinado. |

### Compatibilidad y orden

Primero se requiere un servidor compatible con identificadores de ciclo. El validador anterior puede reabrir un presupuesto como enviado aunque haya tenido otro estado. La prueba cruzada cubrió cuatro estados, clientes diferentes y pérdida de respuestas. Hay que conservar la compatibilidad mientras existan documentos creados con el contrato nuevo. No reconstruir una identidad por fecha, número visible o posición de un evento de auditoría.

El laboratorio 17becd45 rechazó los lotes de conversión y retorno de 325 y 282 destinos. En ambos faltaba cobertura para 34 destinos de historial y 11 de dependencias financieras. El control de rechazo técnico confirmó únicamente el comprobante y la liberación. Esta evidencia se limita al laboratorio. No se modificaron las reglas ni se probaron escrituras comerciales en la base original.

La vista de Clientes del auditor se conserva aparte. Incluye alta y edición, búsqueda, domicilios y consulta local del padrón fiscal. No se incorporaron datos del padrón ni el servidor de vista. Antes de unir las fuentes se debe verificar el alcance de cada acción, el ciclo de sesión, los permisos y la conservación del nombre fiscal, condición impositiva, fuente y fecha.

### Verificaciones de uso reservadas al titular

1. Confirmar la revisión efectiva de servidor y cliente y el estado de los vínculos existentes antes de convertir un presupuesto.
2. Medir desde la confirmación hasta la ficha utilizable y registrar las etapas sin datos comerciales. Comprobar un solo número, una sola venta y un único ciclo activo.
3. Tras un corte consultar la operación pendiente antes de repetirla. Al volver verificar estado original del presupuesto, importes, historial y ausencia de duplicados.
4. No usar ventas ni clientes de producción para probar cascadas o recuperaciones. Las pruebas destructivas requieren una copia separada y restaurable.

Nota de integración externa. La ficha fiscal del auditor distingue nombre y apellido editables, razón fiscal, condición impositiva, fecha y origen. Queda pendiente contrastar la condición impositiva por destinatario al emitir. La letra A por sí sola no acredita la condición del comprador. No se emitieron comprobantes ni se consultó el padrón desde esta rama.

## Cierre de la ronda local

Los seis responsables entregaron sus bloques. En 28 lotes sobre 1.786 archivos hubo 16.985 pruebas aprobadas, 74 omitidas, cero fallidas y cero canceladas. Se tomó el código de producto de cbd070e8. Para contabilizar una sola vez cada prueba se sustituyeron los lotes 0 y 1755 por sus ejecuciones sobre aa616e77, con los ajustes de inventario y pruebas. Quedaron fuera 209 archivos para revisión separada. Esta selección local no acredita la puerta oficial de publicación ni tiempos de uso real.

En el emulador con la versión de reglas 17becd45 la conversión y el retorno recibieron HTTP 401 sin cambios parciales. Faltó cobertura de 34 destinos de historial y 11 dependencias financieras. No inferir el estado de producción. Para reestimar la salida hace falta cotejar reglas y versiones compatibles, comprobar el guardado atómico de Compras y eliminación con el proveedor autorizado y completar el circuito integral en una prueba autorizada. No se publicó ni se activó ningún cambio.
