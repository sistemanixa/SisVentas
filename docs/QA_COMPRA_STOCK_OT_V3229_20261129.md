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
| Anular la misma orden vinculada tras instalar o devolver | Se intentó después de instalar 2 y después de devolver 1. El comando real rechazó ambos intentos por reserva propia insuficiente, sin commits ni diferencias en la base. La anulación manual separada siguió aprobada. |
| Perder la respuesta de la recepción de Compra | Se cortó la respuesta HTTP final una vez persistida la recepción. Consultar operación recuperó el aviso. Reenviar el comando con el mismo ID confirmó el guardado original y conservó toda la base. |

Tres corridas sin corte con grafo instalado: medianas clic a aviso en ms: recepción 116 (103–142), entrega 64 (64–64), instalación 79 (79–81), rendición 55 (54–55) y devolución 67 (67–67). Una corrida con cortes artificiales: entrega 294 ms, instalación 274 ms y devolución 267 ms, incluida la consulta inmediata y antes del reenvío de comprobación. El corte del fixture espera 100 ms. Son tiempos locales, no latencia de producción. La cobertura de vínculos avanzó a revisión 9 en los escenarios.

Reproducir: node --test test/qa-current-receipt-to-install.integration.cjs test/purchase-draft-cancel-native.test.cjs. Se necesita Playwright y Chrome para las pruebas. Sin datos reales, publicación ni cambios en las reglas.

Cierre adicional, tres corridas con cortes posguardado en los cuatro pasos: recepción 274 ms (271–306), entrega 281 ms (281–297), instalación 274 ms (273–275) y devolución 283 ms (281–284). Sin cortes: 134 ms (96–139), 64 ms (63–65), 80 ms (79–80) y 67 ms (67–67), respectivamente. Las seis corridas aprobaron ambos rechazos de anulación vinculada. En el rechazo se conservó la orden, OT, remito, inventario y demás registros de negocio. No se midió latencia productiva.

## Selector parcial conectado a la OT

La interfaz v3.22.9 enviaba el saldo completo del renglón. Se conectó el selector existente al mismo guardado de entrega, conservando contexto, preparación, autorización, guard y recuperación. La nueva prueba usa un solo renglón de 3: 4 se rechaza sin iniciar un guardado, 2 se reciben y entregan, 2 se instalan, y una se devuelve. Queda una sola recepción y un solo remito. El menú no muestra Marcar instalado antes de una entrega. Los ensayos históricos conservan sus cantidades y ahora comprueban explícitamente los metadatos de custodia y los cuatro commits atómicos sin puente SDK.

77 pruebas aprobadas, incluyendo los seis archivos de integración y cinco archivos focales adicionales. El selector limita por pendiente; la comprobación física permanece en el servidor. El endpoint vigente no entrega un máximo por reserva propia al selector y el escritor actual conserva su regularización de faltantes. Un tope estricto de reserva propia requeriría un cambio de política del servidor y otro ensayo. No hubo publicación ni datos reales.
