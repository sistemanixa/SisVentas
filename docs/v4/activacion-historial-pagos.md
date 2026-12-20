# Activación del historial de pagos por venta

**Decisión en V4 101dc4ac — mantener desactivado el lector directo.** El ensayo de reglas permite una lectura puntual bajo condiciones. Falta acreditar en el mismo destino la renovación autorizada de la proyección, la exclusión de todos los escritores y la retirada de datos en vistas ya abiertas. Este documento no instala reglas, opciones ni servicios.

## Alcance y condiciones de entrada

- Sólo Detalle de venta. No habilita listados, búsquedas, exportaciones, altas, modificaciones, cobro ni anulación. La vía ordinaria es una solicitud autenticada de registro de venta con `?para=pagos` mediante `SVCommercialOwnership.request`. La selección se hace **antes** de la lectura. La vía directa exige `SVSalePaymentHistorySDK === true`. El lector no debe cambiar de vía para rescatar un rechazo.
- En el cliente exigir vista visible y vigente, conexión, misma aplicación de Auth y RTDB, mismo usuario autenticado y lógico, base, rol, revisión positiva de permisos, época de sesión, ruta y venta. Sin suplantación. Verificar antes y después de cada lectura. La vía directa exige módulo `detalle` y, para un rol distinto de `admin`, `responsableUid` idéntico al usuario. La vía ordinaria admite iniciar la consulta con venta o detalle, su autoridad decide. La asignación técnica, el nombre y la autoría por sí solos no habilitan la vía directa.
- En el servidor las dos hojas deben exigir las lecturas originales de venta **y** pagos, perfil vigente, índice de permisos v2 y detalle. Verificar denegación por rol, revocación, cambio de responsable y eliminación. Un administrador también debe satisfacer la política efectiva. Sin lectura de colección, cobertura ni escritura de cliente. Comprobar toda concesión heredada en ancestros en el corte completo. La interfaz no sustituye estos controles.
- Antes de activar, cotejar cada lector y escritor desplegable contra un mismo corte identificado. La referencia A5AF4D9C y la composición 14968e98 son de laboratorio. Esta última ocupó 10 470 853 bytes y dejó 14 907 de margen en aquel ensayo. No acreditan la versión de una base en uso.

## Construcción y vigencia

1. Tomar un corte exhaustivo y estable de ventas, pagos e índice `sv_labor_indexes/paymentRefs_v1`. Validar que el índice coincide con el reconstruido desde originales. Exigir exclusión o comparación condicional hasta publicar. No usar una lectura de colecciones desde el navegador.
2. Construir `sv_sale_payment_history/v1` con `sale-payment-history-projection.prepare`. Por venta se unen referencias, se eliminan duplicados por clave y se comprueba pertenencia. Más de 1 000 candidatos para una venta impide publicar el corte parcial. El límite es previo al filtrado y no invalida un cobro confirmado.
3. Publicar juntos `coverage`, `records/$saleKey` y `current/$saleKey` mediante autoridad habilitada de mantenimiento. Debe retirarse también toda entrada sobrante. Las dos coberturas necesitan esquema 1, disponibilidad y coincidencia exacta de generación, secuencia y huella del criterio de asociación. La cobertura de historial contiene además revisión y cantidad de ventas. No reutilizar una generación antigua para reconstruir un índice distinto.
4. Exigir registro, historial y marcador completos, revisión positiva coincidente, generación, clave, ID visible y ciclo de conversión concordantes con el original. En una misma generación avanzar la revisión al reconstruir. La apertura nunca sustituye una identidad visible por otra con la misma clave. El lector valida cantidad, arreglo sin huecos e importes vigentes sin anulados. RTDB puede omitir un arreglo vacío de cantidad cero. Para fuente histórica `legacy` sólo admitir importe verificable contra la venta y cero filas. No inventar pagos individuales. Las fuentes `global` y `embedded` exigen conciliación de la suma.
5. Releer con operador autorizado las dos hojas y el original, probar además un operador sin acceso. Comprobar cambio de base, sesión, revisión y ciclo durante la apertura y con el detalle ya abierto. Retirar estado al perder vigencia. El marcador final acredita el corte de lectura, no cambios posteriores. La vista preparada en memoria no recibe por sí sola una garantía de actualización remota continua. Antes de activar exigir invalidación o revalidación ante cambios externos y reconexión, sin servir caché como prueba de vigencia.

## Qué debe entrar en la misma decisión de escritura

| Cambio | Garantía necesaria |
|---|---|
| Venta completa o cualquier campo | Retirar `current/$saleKey/complete` de cada clave afectada. Incluye alta, edición, responsable, ciclo, conversión, vuelta a presupuesto y retiro de reclamo. Un identificador visible reciclado no conserva la anterior vigencia. |
| Pagos, referencias, normalización de alias, índice o sustitución global de ventas | Retirar `coverage/ready` global. Una reasociación puede afectar más de una venta. Si además cambian ventas puntuales, retirar sus marcadores. Mantener los registros inválidos fuera del lector. |
| Registrar o anular por comando coordinado | Sólo con ambas opciones internas de historial y secuencia, operador de usuario con UID concordante y acción exacta, índice válido y pagos completos en el lote. Avanzar secuencia exactamente en uno conservando generación y huella. Esa diferencia impide ambas lecturas de la generación anterior, incluso si sus banderas siguen verdaderas. No aplicar esta excepción a otro escritor. |
| OC vinculada, preparación, confirmación, recepción, anulación, Exterior, bajas y mantenimiento fuera del guard | Inventariar las rutas efectivamente escritas, incluidas las derivadas. Aplicar el retiro por venta o global que corresponda dentro del mismo lote. Si no se admite el lote completo, bloquear la activación. No considerar suficiente un cambio del índice financiero o del historial de clientes. Una OT que sólo toca custodia y stock no implica por sí sola un cambio del historial de pagos. |

`createLaborRuntime` toma `SALE_PAYMENT_HISTORY_WRITES_ENABLED` para el retiro explícito. `salePaymentHistorySequence` es una opción interna desactivada por defecto y depende de la anterior. No basta con encender el lector o el guard. Revisar también clientes anteriores, importaciones y reparaciones que escriben fuera de ese guard. No aceptar escritores que dejen un original nuevo con una proyección antigua todavía legible.

## Coste lógico por operación

| Operación | Trabajo y límite |
|---|---|
| Apertura ordinaria | Una solicitud de aplicación por consulta nueva. No equivale a una lectura interna del servidor. |
| Apertura directa correcta | Tres lecturas puntuales consecutivas en orden de registro, venta original y marcador final. Cero escrituras. Transfiere el historial de esa venta completo. Puede detenerse antes por rechazo. Las comprobaciones de cobertura pertenecen a las reglas. |
| Misma apertura vigente | El lector comparte la promesa o el estado de esa apertura sin otra consulta. No compartir entre usuarios, bases, revisiones, ciclos ni aperturas distintas. Reintentar exige una nueva verificación. |
| Invalidación | Hasta una hoja por venta afectada y una global, deduplicadas dentro del lote. La excepción de secuencia añade cero hojas de historial al lote que ya actualiza el índice. Puede dejar temporalmente ilegibles **todas** las ventas. |
| Regeneración local de cobro | Para N ventas, hasta 2N + 1 destinos, incluso cuando sólo cambia una venta, porque avanza la revisión común. El plan local exige 2N + 1 ≤ 18 000 y límites separados de 8 MiB para entrada comprobada y parche. La variante SQLite acota originales pero mantiene el padrón y revisiones comunes. Repetir un corte ya conciliado no debe generar otra escritura. |

Son operaciones lógicas del código. No se midieron latencia, facturación ni transferencias reales. El reconstructor local requiere igual cantidad de ventas y comprobante de registro o anulación de pago. No es un publicador RTDB ni resuelve altas o bajas del padrón.

## Rechazos, conflicto y recuperación

- **Lectura 401, 403 o permiso denegado.** Descartar la respuesta, retirar datos y acciones dependientes y mostrar pagos sin verificar. Invalidar el contexto afectado y comprobar sesión, base, rol, autorización y cobertura antes de una nueva apertura. No interpretar como saldo cero. No consultar toda la rama, cambiar a otra identidad, usar un resumen anterior ni cambiar automáticamente de transporte.
- **Escritura 401 o acuse perdido.** Detener el envío y conservar el pendiente con el mismo identificador. Un 401 no identifica por sí solo qué condición falló. Una vez revalidado el mismo actor y base, consultar por vía autorizada el comprobante y cotejar operación, huella, originales y secuencia. Si coinciden, recuperar el resultado y renovar la lectura sin volver a cobrar. Si el comprobante no es consultable o el resultado es incierto, mantener pendiente. Si se acredita que no hubo escritura, corregir primero el contrato y exigir una nueva decisión explícita. Nunca suprimir los retiros y reenviar tras el rechazo.
- **Conflicto 409 o comparación vencida.** Una intención distinta con el mismo ID requiere revisión. No sobrescribir al tercero ni restaurar una versión anterior. Si perdió la comparación el publicador, descartar su plan y reconstruir desde un corte nuevo, sin repetir la operación económica. Un recibo antiguo no puede reabrir un marcador retirado después por Compras.
- **Evidencia anterior de emulador, datos ficticios.** En el ensayo integrado de cobro el retiro explícito obtuvo 401 y la relectura tras liberar la exclusión coincidió con el árbol previo. El control sin retiro confirmó escritura, por lo que no sirve como solución. En el ensayo separado con secuencia, el registro pasó de 0 a 1 y la anulación de 1 a 2. Ambas hojas quedaron denegadas tras cada cambio. Las revisiones 2 y 3 volvieron a leerse tras recargar la proyección como semilla de laboratorio. Se observó total 20 → 50 → 20, dos filas al final, repetición sin duplicados, conflicto 409 y revocación. La recarga de semilla no prueba publicación autorizada ni exclusión concurrente en RTDB.

## Retirada y condiciones para reabrir

Detener nuevas aperturas directas, retirar respuestas en vuelo y caché del detalle, preservar diarios y comprobantes. Volver a la vía ordinaria sólo como configuración deliberada para nuevas aperturas tras verificar su propia autorización y paridad. Si tampoco está disponible, mantener el detalle de pagos bloqueado. Conservar las invalidaciones mientras quede cualquier lector directo. No revertir pagos, bajar secuencias, reponer banderas manualmente ni borrar evidencias. Para reabrir exigir cobertura completa reconstruida bajo exclusión, control de escritores antiguos y concurrentes, negativos por rol y revocación, recuperación de acuse y comprobación de la vista con la versión y el perfil previstos.

## Referencias del corte

- `js/core/sale-payment-history.v1.js` y `js/core/commercial-ownership.js` para selección, sesiones, apertura y descarte. `js/app.v4.0.0.js` para presentación de pagos sin verificar.
- `test/helpers/payment-history-rules-lab.cjs`, `test/payment-history-integrated.test.cjs` y `test/payment-history-rules.integration.cjs` para la composición exclusiva de ensayo.
- `cotizador/labor-runtime.js`, `cotizador/labor-guard.js`, `cotizador/sale-payment-history-invalidation.js`, `cotizador/sale-payment-history-projection.js` y `cotizador/sale-payment-history-rebuild-local.js` para opciones, límites y decisiones de escritura.
- `test/sale-payment-history-outside-guard.test.cjs`, `test/sale-payment-history-external-sqlite.test.cjs`, `test/sale-payment-history-sdk.test.cjs` y [conciliación de bajas](c3-conciliacion-historial.md) para excepciones y recuperación.
