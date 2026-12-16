# Entregas de V4 a auditoría

El coordinador registra el hallazgo y su prueba de aceptación, distribuye el trabajo por especialidad, revisa los cambios aislados y entrega un paquete único por bloque. Si falla una prueba, vuelve al responsable con la reproducción. El auditor recibe el commit y el alcance validado. Distinguir una revisión terminada de un defecto corregido.

## Primer paquete local desde bad884a4

| Frente | Evidencia | Estado |
|---|---|---|
| Identidad en Compras | Una operación local sin intento evita una consulta de identidad. Se conservan los controles al capturar, enviar y resolver un pendiente. Una referencia que aparece durante el retorno impide comunicar ausencia. | Integrado. Falta medir red real del SDK |
| Marca SisVentas 4 | Arranque, acceso, lateral, Novedades, título y aplicación instalada. Inspección aislada del acceso y del menú en Chrome a 390 y 1280 px en ambos temas. | Integrado. Sin recargar la sesión real |
| Reversión PRUEBA | Anular OC recupera cantidad física 10 → 12 → 10. En la simulación quedan 74 rutas distintas, incluido costo de venta, pendiente, estado y revisiones. | Reversión íntegra fallida. No habilitar como limpieza de pruebas |
| Recepción | Las órdenes independientes siguen esperando la proyección global. Alternativa condicional sólo en memoria. Última admisión nativa rechazada sin escritura. | Bloqueado |
| Pruebas combinadas | 628 pruebas Node seleccionadas sin fallos ni omisiones. El ensayo de reversión anterior es independiente y no está en este conteo. | Falta suite integral |

## Revisión de 1130 px solicitada por auditoría

| Responsable | Observación a reproducir | Criterio |
|---|---|---|
| Frontend | Productos, precio cortado, separación de foto y código, altura previa a filas | Importe completo y primer producto legible |
| QA | Presupuestos, identificador, fecha, cliente, creador, cinco acciones y filtros | Lectura sin ambigüedad y todas las acciones disponibles |
| Backend | OT, fecha y hora, tipo, técnico, color de filtros | Diferenciar filtro y vencimiento |
| Arquitectura | Dashboard, gráfico y mejor día | Verificar rango, filtro y unidad antes de atribuir error |
| Integración | Dashboard, bordes y cotización | Valores completos y controles operables |
| Seguridad | Acciones compactas y roles | Conservar controles efectivos y capacidades permitidas |

Sólo evaluación de estos cambios de distribución. No usar datos de producción ni la instancia del titular para las pruebas.

[Reproducción de las 74 diferencias](V4_PRUEBA_ANULACION.md). Caracterización verificada. Restauración integral fallida.
