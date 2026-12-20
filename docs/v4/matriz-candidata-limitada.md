# Matriz de la candidata limitada del 20 de diciembre

**Decisión de este corte**. Conservar la operación vigente de V3 en su origen. Mantener V4 en un entorno aislado de prueba hasta garantizar continuidad de recepción, ausencia de intentos sin conciliar y control de los escritores. No hay autorización de publicación ni de limpieza real.

La evidencia identifica la interfaz de trabajo `88d4a941`, la capa visual externa `002DFC1C`, V3 `f6d65558` y la [variante de servicio 22f](candidata-20-servicio.md). Son piezas separadas. El servidor de referencia informado por Coordinación es `cotizador-retorno-1217a`. La comparación local se hizo con las fuentes disponibles, sin consultar una instancia. Las cifras de pruebas corresponden a conjuntos que pueden solaparse.

## Riesgo de duplicación al volver de versión

En memoria, tras perder la respuesta de OC-0001 de V4, V3 no detectó el intento y un operador que repitió los artículos generó OC-0002. La cantidad en compra pasó de 2 a 4. En sentido inverso V4 bloqueó el diario V3 sin base. Sólo la instancia V3 original acreditada pudo resolverlo. Ver el [mapa de actualización de inventario](oc-inventario-v3-22f.md).

En cobros, la misma pestaña y el origen principal compartieron el diario. V3 detectó el intento y confirmó por identificador y huella con un solo cobro. En una base alternativa ficticia el diario con sufijo quedó fuera de la vista de V3 y repetir voluntariamente un pago de 20 sobre una venta histórica llevó el total a 40. En ventas convertidas el servicio 22f rechazó el pago V3 por falta de ciclo. No deducir la base del intento ni copiar el diario entre versiones.

## Alcance por operación

| Operación | Comprobación local | Condición pendiente o alternativa |
|---|---|---|
| Inicio y cambio de perfil | Chrome a 390 y 1280, retiro de identidad antes de terminar la preparación del perfil nuevo. Retiro de deuda y listas. Recuperación automática al llegar la última fuente en cualquiera de tres órdenes | Verificar un inicio completo con directorio y proyecciones autorizadas. El arnés intercepta el transporte. |
| Alta y consulta de Clientes | Formulario y cancelación sin escritura. Desactivación reversible contrastada por sede | El borrado definitivo de un grupo o una sede exige control de vínculos, diario común, originales recuperables y exclusión efectiva. No restituir el borrado anterior por cascada. |
| Presupuestos y ventas | Confirmación con identidad y revisión, control antes del envío, reanudación por comprobante. El retorno de una conversión histórica inequívoca se contrastó con V3. En WhatsApp la apertura deja el envío por completar | El retorno con identificador de ciclo exige capacidad de servidor. La baja de un convertido con venta se bloquea. Verificar [cobertura de vínculos](precontrol-vinculos-presupuestos.md) antes de habilitar bajas. Una denegación de lectura de la venta canónica impide incluso descartar el borrador. |
| Baja de venta o desvinculación | Impacto y controles de 22f en memoria. Se ensayó recuperación en adaptadores aparte | 22f no aporta por sí sola la custodia íntegra de originales ni restauración comercial. No habilitar la baja por esa evidencia. |
| Cuenta y Cobranzas | Ida y regreso a la misma cuenta en Chrome. Comandos en memoria con dos sedes, cobro parcial y anulación sin duplicar. Los movimientos conservan la identidad de la sede | Conservar la consulta comercial. El historial directo requiere publicación coherente por todos los escritores. No atribuir ciclos a pagos anteriores sin prueba ni mezclar índices de versiones distintas. |
| Compras | Detalle consultable. Sin proveedor, aviso previo y registro deshabilitado. Control del rol, revisión y versión de acceso antes de enviar el lote. Se conserva Verificar guardado ante incertidumbre | La recepción comercial sigue en V3 en su entorno vigente. No trasladar una sesión a V4 para completarla. El modelo sin reservado y la anulación condicional quedan fuera de 22f. |
| Inventario y OT | Cierre por recibo y checklist independiente. Falta inicial de una unidad regularizada con auditoría. Ante cambio de revisión, nueva decisión del operador. Devolución administrativa de unidades no instaladas conserva el ajuste | Deshacer entrega con reversión neta no está acreditado en 22f. Confirmar actualización del inventario en cada consumidor y resolver acuses antes de cualquier cambio de generación. |
| Interfaz, agenda y comprobantes | Chrome aislado con menú, permisos, gestos, acta de dos domicilios y control del visor. La prueba visual evita enviar, imprimir o guardar operaciones reales | Falta aceptación sobre un único conjunto final. La prueba de arnés no reemplaza la intervención autorizada sobre datos reales. |

## Cómo preservar los pendientes

1. Identificar la base, el usuario, el cliente de origen y el estado de cada intento antes de cerrar sesiones o sustituir activos. Mantener la pestaña de origen, el diario y la versión correspondiente. Una pestaña nueva no demuestra que la anterior esté libre.
2. En V3 la clave del intento de Compra identifica al usuario sin incluir la base. V4 la conserva y bloquea el trámite. Volver a la instancia V3 de origen acreditada y consultar allí. No copiar ni adaptar la clave a mano. Si la procedencia no puede acreditarse, mantener el bloqueo.
3. En sentido inverso V3 ignora la clave de V4 que incluye la base. En el ensayo de alta con acuse perdido, repetir voluntariamente los artículos generó una segunda orden con otro número y elevó en compra de 2 a 4. Una respuesta sin pendientes en V3 no habilita a repetir la operación de V4.
4. Conciliar recibo y proyección con el servicio correspondiente y verificar que ya no haya intentos, aprobaciones utilizables ni eventos pendientes. Separar el bloqueo de nuevas operaciones de la atención de consultas y trabajo iniciado. No poner en sólo lectura el servicio que aún debe resolver intentos o completar proyecciones.
5. Antes de una reversión probar que el cliente y servicio anteriores pueden leer el estado resultante. Si hay conversiones o pagos que requieren otro contrato, suspender el cambio. Nunca suponer que recuperar archivos web revierte datos o comprobantes.

## Inventario y recepción

Con V3 y servicio 22f simulados se verificaron ocho recepciones parciales. De tres unidades en compra quedaron dos y luego una. Si el destino era libre, el saldo general subió de cero a dos. Si la orden estaba asignada a una venta, subió la reserva. Al instalar una unidad quedó una reservada y una consumida. Perder la respuesta requirió consultar el comprobante sin duplicar la recepción.

El corte `18e04c06` actualiza la referencia visible en Listas sin modificar la decisión de cuánto comprar. También actualiza las métricas abiertas y el selector de productos. Ante respuestas de OT y Compras en orden inverso conserva la revisión acreditada en esa suscripción. Al reiniciar la fuente se requiere volver a verificar disponibilidad. La prueba de cliente estricto sobre `88d4a941` pasó 26 casos en una copia separada. La [convivencia de entregas de OT](convivencia-entregas-ot.md) exige coordinar los dos módulos y el servicio. La activación exige cumplir el [procedimiento de drenaje](drenaje-recepcion-oc.md), incluido el retiro de emisores anteriores y la conciliación de solicitudes aún sin aprobación.

## Evidencia y límites de operación

El [acta de recepción](acta-corte-recepcion-22f.md) separa el diario con base de la clave anterior. La [prueba de reentrega](oc-reentrega-22f.md) verifica un único cambio tras dos interrupciones en procesos distintos. La entrega automática externa sigue pendiente. Las [barreras entre versiones](barreras-v3-v4.md) incluyen caché y almacenamiento. La [variante estricta](oc-exclusion-rollback-22f.md) es un experimento separado que exige autoridad y exclusión externa. No sustituye al servicio de referencia.

**Limpieza y aceptación**. Conservar registros de prueba y evidencia de cada operación que aún deba conciliarse. Antes de cualquier limpieza real, identificar registros y relaciones, revisar respaldo y recuperación, obtener autorización y verificar el estado posterior. No borrar registros para dar por cerrada una prueba. La aceptación integral y la limpieza del tablero corresponden a una instancia posterior autorizada.
