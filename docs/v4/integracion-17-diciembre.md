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
