# Circuito integral: integración local del 30/11/2026

Estado de trabajo, no certificado de publicación. Producción continúa en v3.22.14 y servidor234 mientras se cierra esta integración. No se usaron registros reales para las pruebas de este bloque.

| Tramo | Evidencia local | Límite |
| --- | --- | --- |
| Presupuesto a venta | Conversión, permisos, autoría y costos originales | Los casos focales no constituyen una única sesión de navegador de todo el circuito |
| Venta confirmada a detalle | Apertura por clave y recuperación de lecturas verificadas | No requiere descargar todas las ventas para abrir una ficha |
| Venta a OT | Servicio idempotente por venta; asociación puntual | En revisión la espera y comunicación del resultado posterior al cobro |
| Compra a recepción, entrega, instalación y devolución | Cadena ficticia en el mismo estado, sin resembrar entre pasos | Recepción usa tres comandos coordinados y una escritura SDK exacta de inventario/resumen; no afirmar una sola escritura para todo |
| Cobro completo a comisión automática | En integración la pertenencia canónica de las cuatro referencias técnicas de pago | Índice incompleto o conflicto debe quedar pendiente, nunca equivaler a cero pagos |
| Comisión manual administrador | Validación incluso si la venta ya estaba habilitada; aprobación y registro únicos | Conserva costos originales; no modifica comisiones históricas |
| Comisión a cuenta laboral y gasto | Cadena ficticia verifica un solo movimiento y gasto, con reintento sin duplicar | No crea un asiento automático de Caja inexistente |
| Caja | En integración: arqueo desde fuente autorizada, centavos, ACK e intención recuperable | El arqueo captura saldo; no se presenta como cierre contable atómico |
| Borrado de venta con entrega de prueba | Reversión recalculada, un producto y una OT sin instalación ni devolución | No acredita recepción física; materiales reales requieren devolución desde OT. Rules candidatas aún requieren cierre de composición y despliegue |

## Comprobaciones integradas realizadas

Primera tanda: 89/89 casos de comisión manual y cadena compra/stock/cobro/comisión. Segunda tanda: 115/115 casos de conversión, apertura por clave, recuperación de lectura, ciclo OT y seguridad del borrado. Son pruebas focales ficticias; todavía no son la puerta completa de publicación. La prueba adicional de stock regularizado se integró después de estas tandas y conserva su evidencia independiente de 39/39 del chat que la entregó.

La cadena de stock conserva reservas ajenas. Revertir una entrega de prueba restaura el stock anterior, incluidas las regularizaciones: no inventa unidades recibidas. Si hubo recepción física de una devolución, el circuito de devolución deja su trazabilidad y el borrado de prueba deja de ser aplicable.

## Cierre pendiente

Integrar las entregas finales de generación automática, Caja y resultado poscobro; comprobar la copia inmutable y marcadores15; ejecutar pruebas específicas de la composición final y una sola puerta completa. Coordinar la actualización de8766 antes de recargar la ventana del titular. No publicar en paralelo con el otro chat ni afirmar Rules, servidor o Hosting aplicados basándose en Git.
