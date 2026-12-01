# Circuito integral: integración local del 30/11/2026

Estado de trabajo, no certificado de publicación. Producción continúa en v3.22.14 y servidor234 mientras se cierra esta integración. No se usaron registros reales para las pruebas de este bloque.

| Tramo | Evidencia local | Límite |
| --- | --- | --- |
| Presupuesto a venta | Conversión, permisos, autoría y costos originales | Los casos focales no constituyen una única sesión de navegador de todo el circuito |
| Venta confirmada a detalle | Apertura por clave y recuperación de lecturas verificadas | No requiere descargar todas las ventas para abrir una ficha |
| Venta a OT | Servicio idempotente por venta; se espera el resultado OT junto con la comisión después del cobro confirmado | Un fallo posterior informa pendiente y no reenvía el pago; no garantiza trabajo después de cerrar el navegador |
| Compra a recepción, entrega, instalación y devolución | Cadena ficticia en el mismo estado, sin resembrar entre pasos | Recepción usa tres comandos coordinados y una escritura SDK exacta de inventario/resumen; no afirmar una sola escritura para todo |
| Cobro completo a comisión automática | Índice de pertenencia genuino, cuatro referencias técnicas y comprobación fresca final | Índice incompleto o conflicto debe quedar pendiente, nunca equivaler a cero pagos; límites de tamaño materializados, sin medición de latencia productiva |
| Comisión manual administrador | Validación incluso si la venta ya estaba habilitada; aprobación y registro únicos | Conserva costos originales; no modifica comisiones históricas |
| Comisión a cuenta laboral y gasto | Cadena ficticia verifica un solo movimiento y gasto, con reintento sin duplicar | No crea un asiento automático de Caja inexistente |
| Caja | Arqueo desde saldo original autorizado, centavos, ACK e intención recuperable; Retiro conserva semántica de egreso | El arqueo captura saldo; no es cierre contable atómico. La recuperación de intención es de esta ventana, no un buzón persistente tras recargar |
| Borrado de venta con entrega nunca realizada | Reversión recalculada, un producto y una OT sin instalación ni devolución; exige intención explícita ligada al comando y confirmación adicional | El borrado normal veta la custodia. No acredita recepción física; materiales reales requieren devolución desde OT. Rules candidatas todavía no aplicadas |

## Comprobaciones integradas realizadas

Primera tanda: 89/89 casos de comisión manual y cadena compra/stock/cobro/comisión. Segunda tanda: 115/115 casos de conversión, apertura por clave, recuperación de lectura, ciclo OT y seguridad del borrado. Son pruebas focales ficticias; todavía no son la puerta completa de publicación. La prueba adicional de stock regularizado se integró después de estas tandas y conserva su evidencia independiente de 39/39 del chat que la entregó.

La cadena de stock conserva reservas ajenas. Revertir una entrega de prueba restaura el stock anterior, incluidas las regularizaciones: no inventa unidades recibidas. Si hubo recepción física de una devolución, el circuito de devolución deja su trazabilidad y el borrado de prueba deja de ser aplicable.

## Cierre pendiente

Producto integrado y congelado en08ab773c; versión15 efectivamente recargada en8766, sin escrituras reales. Puerta completa:12.372casos,12.214PASS,13FAIL,145omitidos,exit1. No se presenta como aprobada: se cierran sus archivos afectados con focos y fixtures completas, conservando las comprobaciones económicas. El caso de scroll de Compras pasó3/3 aislado sin cambios; su fallo en el lote completo no tiene causa certificada.

La prueba fría de alta a ficha pasó3/3 sobre15 sin consultas de listados Ventas/Cobros; apertura puntual9/9, circuito físico4/4 y Caja nativa2/2. La candidata de reglas, idéntica a la derivada de la lectura remota fresca, pasó la cascada exacta en emulador propio y rechazó producto ajeno y repetición. Estas evidencias no certifican todo el circuito contra Rules productivas ni una sesión física del sistema operativo.

Faltan cerrar los focos restantes y el artefacto efectivo sobre los bytes nativos234, comprobar composición y ejecutar la publicación coordinada. No publicar en paralelo con el otro chat ni afirmar Rules, servidor o Hosting aplicados basándose en Git.
