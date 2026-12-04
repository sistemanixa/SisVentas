# Separación: contrato en preparación

Este bloque es un modelo y una protección candidata. No está conectado al botón ni activado en Rules/servidor/Hosting. No permite afirmar que la separación directa funciona todavía.

`js/core/purchase-split-model.js` propone liberar los hijos y guardar una referencia tipada `splitBase` a la revisión posterior exacta de la conjunta. La conjunta conserva íntegros sus ítems y simulador históricos, con un manifiesto finito de hasta veinte hijos y un destino opcional de extras. El plan no copia objetos arbitrarios al SDK ni reserva, recibe o aplica costos.

`resolve({childKey,child,joint})` comprueba revisión, operación, estado cancelado, fuente, índice y venta técnicos. Deriva un DTO de edición separado por línea, conservando cantidades y precios sin recotizar. Los extras quedan exclusivamente en stock. Reinicia la elección de entrega y los gastos compartidos para revisión, sin replicar totales de la conjunta. No interpreta costo cero como ausencia. Una referencia activa persiste aunque se renombre el hijo: nunca se decide materialización sólo por igualdad de operación.

El DTO lleva `expected` con revisión y operación del padre e hijo; `consume(result)` entrega su copia privada una sola vez. Esta capacidad local no autoriza al cliente frente al servidor. La aprobación de una operación debe obtener fuentes autorizadas frescas y volver a derivar su propio plan. Primera edición: materializar un simulador v6 completo con `materializedSplitBaseId/Revision` y retirar `splitBase` en el mismo commit validado. Hasta entonces, lectores, confirmación, costos y PDF necesitan el DTO resuelto.

`cotizador/purchase-split-reference-guard.js` descubre sólo punteros `/splitBase` de los dependientes explícitos. Bloquea mutación o borrado del origen mientras se use, vuelve a comprobar antes del commit y falla cerrado ante formas desconocidas o lecturas fallidas. No concede autoridad ni escribe. El generador separado `purchase-split-reference-rules.cjs` restringe los permisos existentes de padre y hojas: no agrega grants. Todavía falta comprobarlo nativamente e integrarlo con todas las rutas de borrado; el helper por sí solo no protege producción.

`purchase-preparation-model.js` prepara el snapshot inicial y únicamente las dos hojas de vínculo/estado de la venta. Comprueba identidad de línea, cantidad, código, claves y snapshot original; no altera precios públicos, garantías, pagos ni comisiones. Es un constructor de procedencia, no un autorizador: cobertura completa de materiales comprables, catálogo/proveedores y permisos deben derivarse de fuentes confiables frescas en la admisión.

Pruebas puras: 58 aprobadas entre separación, referencias y preparación desde venta. Falta: contrato SDK+Rules para crear referencias y materializarlas; veto de padre nativo y wiring de todos los consumidores; validación visual; pruebas cruzadas con órdenes, recepciones y costos. Sólo datos ficticios. Producción y ventanas 8765/8766 intactas desde este bloque.

Coordinación: este chat mantiene list-edit, stock-create, separación y modelo de preparación. Empleado 1 implementa órdenes, recepciones, costos/venta y eliminaciones relacionadas en su copia compras-costos-firebase-20261204. Los módulos compartidos y sus Rules se integran sólo después de fijar los contratos; no se sobrescriben archivos completos del otro chat.
