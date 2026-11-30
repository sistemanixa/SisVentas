# QA local de Compras, Stock y OT · v3.22.9

Base web 78ec3bd5de555ab7355ed59794b771305b115a25. Los módulos de producto de esa base están intactos. El servidor local del ensayo ejecuta rutas y escritores del checkout, usa sesión y almacenamiento ficticios, y bloquea el tráfico externo. Se instaló el grafo desde originales ficticios con el preparador real y se habilitó su mantenimiento en el guard, sin activar la ruta anterior de actividad de borrado. El fixture conserva las demás proyecciones coordinadas para detectar cambios colaterales. No es una copia del runtime desplegado ni una prueba de Rules remotas.

| Caso | Resultado |
| --- | --- |
| Compra vinculada, recibir 2 de 3 | Diálogo real. Una recepción, 2 reservadas para la venta, 1 en compra. Rol ficticio con Detalle de Ventas y corrección de costo. |
| Entregar 2 | Solo el renglón de dos; otro renglón queda pendiente. Un remito de 2. Cero unidades consumidas. |
| Instalar 2 | Dos consumidas, reserva propia en cero. Segundo clic conserva el estado. |
| Rendir y recibir devolución de 1 | Queda 1 instalada y 1 devuelta. Aumenta en 1 el stock general, consumo final 1. Segundo intento conserva la base. El remito histórico sigue indicando 2. |
| Respuesta HTTP perdida después del commit | Entrega, instalación y recepción de devolución recuperadas con Consultar operación. Reenviar el mismo identificador devuelve éxito, conserva stock, OT, remitos y número de commits. |
| Anular una compra manual recibida | Prueba de interfaz en ancho 390 y 1280. Revierte 2 unidades, conserva el historial y emite un solo commit de anulación. Política focal: 18 aprobadas. |
| Anular la misma orden vinculada tras instalar o devolver | Pendiente de prueba integral específica. Los 2 ensayos de interfaz de anulación usan una orden manual separada. |
| Perder la respuesta de la recepción de Compra | Cubierto en el fixture previo con otra composición. En esta prueba de v3.22.9 con grafo instalado se corta la respuesta de las tres operaciones OT, no la de Compras. |

Tres corridas sin corte con grafo instalado: medianas clic a aviso en ms: recepción 116 (103–142), entrega 64 (64–64), instalación 79 (79–81), rendición 55 (54–55) y devolución 67 (67–67). Una corrida con cortes artificiales: entrega 294 ms, instalación 274 ms y devolución 267 ms, incluida la consulta inmediata y antes del reenvío de comprobación. El corte del fixture espera 100 ms. Son tiempos locales, no latencia de producción. La cobertura de vínculos avanzó a revisión 9 en los escenarios.

Reproducir: node --test test/qa-current-receipt-to-install.integration.cjs test/purchase-draft-cancel-native.test.cjs. Se necesita Playwright y Chrome para las pruebas. Sin datos reales, publicación ni cambios en las reglas.
