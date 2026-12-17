# Segunda ronda de SisVentas V4 · 17 de diciembre

Punto de partida local 60acf31b. El alcance de los resultados es técnico y con datos ficticios. No se cambiaron permisos efectivos ni se usó la instancia de Gonzalo. Se mantiene la [matriz de 61 casos](casos-17-diciembre.md).

## Primer tramo

| Fase | Cambios y evidencia | Condición pendiente |
|---|---|---|
| Arquitectura | Registro de 183 operaciones y 45 módulos actualizado con los archivos de integración. Pruebas de compatibilidad verifican el contenido de los consumidores. | Confirmar qué servicio y reglas están activos en la instalación autorizada. |
| Recepción | 5d5dd413 protege la ficha, cb0c5b6b añade almacenamiento condicional de ensayo y 13cb278e revisa los índices. El emulador 90e475e7 admite simple con índices, deniega vinculada con cualquiera de los dos. | Un contrato integrado que cubra operador, origen, inventario y proyecciones. El laboratorio dividido acreditó cuatro recorridos y 52 rechazos, sin equivalencia con el árbol compartido. |
| Compras y stock | 6e35ad09 prepara la confirmación sin reserva. cfce34f2 y c34dffaf recuperan la ruta nacional. c61c1e53 y 62438514 conservan metadatos de venta. 73ec90cd corrige IVA y envío de proveedor. | Comprobar el transporte final en el mismo árbol con el resto de las operaciones. |
| OT y entrega | 78124ce9 y cfce34f2 protegen la rendición, corrigen cantidad y recuperan el intento. Ocho recorridos de materiales en navegador aislado. | Enlazar la OT nueva con las claves de la venta del operador y repetir la entrega en el circuito completo. |
| Finanzas y Clientes | d24ac143 y c1bf02d0 añaden alcance, respaldo y recuperación. 19 controles en emulador sin reglas instaladas en ese ensayo. Conversión y retorno en el laboratorio integral admitidos con seis rechazos intactos. | Bajas con autorización efectiva y respaldo externo verificado. Acreditar restauración integral. |
| Administración | 82db8ea5 conserva la condición fiscal del destinatario en la nota de crédito. 81732994 verifica vigencia de Agenda y Oficina. | Homologación y compatibilidad de cliente y servicio fiscal. Sin emisión. |
| Limpieza y rendimiento | 70401d36 renueva caché por contenido. 93c5bf0d comparte solicitudes simultáneas, a98ed53c compara el índice inverso de laboratorio. | Mediciones de uso con interfaz y base original autorizadas. No convertir lecturas de SQLite en tiempos ni ahorro de Firebase. |
| Aceptación | d0699253 reúne pruebas del operador. Se probó en navegador de escritorio con cliente ficticio, presupuesto, venta, pago, confirmación de compra, recepción y recarga en perfil sin índices. Con historial se comprueba el rechazo. | Completar el circuito con los índices activos y la misma configuración de la instalación objetivo. |

## Criterios para una prueba real

- Identificar cliente y servidor exactos, verificar compatibilidad de contratos y fuente de permisos, y documentar el respaldo y su recuperación.
- No usar una venta existente para un nuevo ciclo. Verificar el identificador de cada conversión y que los cobros se apliquen al mismo ciclo.
- En compras, comparar existencia, pendiente, costo, comisión y saldo. Deshacer debe revertir únicamente el efecto neto de la entrega.
- Si se pierde una respuesta, consultar el mismo ID. Un acuse desconocido no autoriza el reenvío.
- La sesión de usuario, las pruebas reales y la publicación requieren su alcance autorizado por separado.

## Composición hasta e09a1431

31 revisiones locales desde 60acf31b. Sin habilitaciones ni cambios en el servidor de la vista. Los resultados que siguen identifican el entorno de cada prueba. Los grupos se superponen y no deben sumarse.

- **Compras**. 9a56b354 separa lo previsto y lo recibido. En la prueba de operador a 390 px se ve la orden de $40 y la recepción de $44 con 2 unidades en General. Un segundo perfil reproduce el rechazo de recepción vinculada y conserva 2 pendientes. La decisión negativa del navegador se inyectó en la prueba. La comprobación independiente del emulador usa el conjunto 90e475e7.
- **OT**. d4ccb032 vincula por las dos claves coincidentes de producto. 5e4a0d4f y e09a1431 incorporan el control de origen y el cotejo de adjuntos sin depender del orden de las propiedades. El recorrido de comandos en memoria consume dos unidades con un remito, conserva el pago de $242, registra la instalación y cierra sin otro descuento. No equivale a una entrega admitida en el árbol compartido.
- **Baja administrativa**. 14a6a6b5 sólo en SQLite de ensayo. El cierre de una OT y el saldo cero no acreditan recuperación física, devolución al proveedor ni reintegro al cliente. Se requieren evidencias explícitas independientes. Sin ellas el rechazo conserva el árbol al reabrir. No hay autorización para aplicar bajas reales.
- **Navegación y borradores**. eea61f9f corrige el retorno cuando la fila todavía estaba oculta. El ensayo móvil usa la opción visible de abrir órdenes y verifica la baja del borrador por transacción local. 70ac1b58 añade búsqueda sin distinguir acentos ni orden del nombre y un indicador de guardado.
- **Paquete y limpieza**. 7fcdd27c incluye las dos fuentes nuevas de OT en el contenedor. La limpieza alcanza exclusivamente auxiliares privados sin consumidores. La huella de archivos de texto es independiente de los saltos de línea.
- **Fiscal**. e09a1431 comprueba documentos y sede, y vincula las notas de crédito al detalle original. Quedan homologación e interoperabilidad real.
- **Reglas de laboratorio**. El generador de materiales produjo 5d8894cb con 10.480.397 bytes. Siete pruebas de contrato en esta copia. El tamaño por sí solo no demuestra admisión. La comparación de índices y permisos debe realizarse con la configuración completa.

## Corte de las 11:45 de Argentina

Desde 60acf31b a e79c9138 hay 39 cambios registrados localmente. El circuito completo sigue pendiente de admisión y verificación. No se recomienda publicación.

- [Resultados por lote](lotes-17-diciembre.csv). De 1.812 archivos, 26 lotes corresponden a 792f4ae8 y dos recontroles a 4e502566. En conjunto 17.407 aprobadas y 74 omitidas. En la primera ejecución hubo dos fallos, la referencia de la acción actualizada y un umbral de consultas indexadas. Pasaron las dos tandas repetidas con el límite intacto. Hay 209 archivos separados de esta batería. No se suman pruebas focales o de navegador, ni se atribuye esta batería a las revisiones posteriores.
- **Clientes**. 07016133 guarda ficha, estructura, índice y OT aplicables bajo una decisión. c786e7b4 pasó cuatro recorridos locales de navegador en 390 y 1280 con dos domicilios. La segunda sede se conservó en presupuesto y venta, y en OT por comandos. La calle se oculta en el listado móvil. 4e502566 distingue conflicto y resultado incierto. a529683e protege el alta rápida. e79c9138 añade auditoría de OT y control de dirección personalizada. 207 controles focales Node posteriores. No hay acreditación de admisión remota para esta combinación.
- **Materiales**. En el emulador 5d8894cb, cuatro guardados admitidos al incluir protocolo y solicitud. Un ensayo alteró el estado sin actualizar sus índices y se admitió el lote. Pendiente el contraste con todas las proyecciones actualizadas. No habilitar ese camino.
- **OT**. La configuración integral rechaza los dos formatos de entrega ensayados. El formato completo carece de cobertura en tres de seis destinos y el compacto en seis de trece. No se cambió la autorización de ningún usuario.
- **Cierre pendiente**. Verificar recepción vinculada e índices en el mismo árbol, entrega y reversión con regularización, concurrencia, recuperación, respaldo y limpieza compartida. La homologación fiscal y las pruebas autorizadas de uso real requieren validación independiente. No se debe eliminar ningún registro para ensayar.

## Verificaciones posteriores al corte

- **Preparación de materiales**. En la revisión de laboratorio con el cambio de 153613d7 se añadieron condiciones sobre el estado de compra, la lista y la última operación de la venta. La prueba del emulador con 5d8894cb pasó los siete casos, incluidos ambos cambios concurrentes con y sin actualización de los índices. Este resultado sustituye la observación anterior sobre la carrera. No acredita recepción ni cancelación. c58ea47a suma condiciones para cancelar y conservar costos, con 96/96 Node.
- **Entrega parcial y devolución**. En memoria, entregar dos unidades con una recibida regulariza sólo una y deja cero. Instalar una no genera otro descuento. Devolver la otra deja una disponible y el reinicio recupera el acuse sin repetir el movimiento. La custodia rendida impide deshacer la entrega. Pruebas en 153613d7.
- **Clientes**. 003d2c63 incorpora el ensayo de auditoría indivisible, sólo en memoria. El contrato de escritura coordinada exige un servicio y la auditoría individual de OT lo excluye. La escritura conjunta queda bloqueada. 72bac67f muestra la dirección en la fila de sede y evita usar la calle de la principal cuando falta la de otra sede.
- **Límites**. Continúan pendientes la entrega de OT y su reversión en el árbol integrado, la recepción vinculada con índices activos, la baja administrativa persistente con autoridad efectiva y el uso real con consentimiento. No se habilitó un transporte alternativo ni se usaron registros comerciales.

## Recontrol de omisiones y entregas posteriores

Se ejecutaron por separado los 74 casos omitidos en las 28 tandas. Integración verificó 65 positivos y ocho fallos. QA completó en Chrome la retirada del editor de Dashboard al cambiar el contexto de datos. Son 66 positivos y ocho fallos en revisiones distintas, entre ellos pruebas de compatibilidad histórica. El resultado original de las tandas se conserva sin sumar estos casos.

| Casos fallidos | Evidencia y condición pendiente |
| --- | --- |
| Cinco fiscales | Tres de las cinco fuentes cambiaron respecto de 6cb0e515. Con las cinco originales pasan las cinco pruebas. Falta validar y versionar la combinación nueva, sin emisión. |
| Relaciones de Compras | OC49 carece de purchase-exterior-source-shape. Requiere un paquete con sus dependencias exactas. |
| Eliminación de venta | sale-delete-delivery-reversal queda fuera del listado cerrado de la prueba de montaje. Verificar el paquete compatible y su reversibilidad. |
| Mapa histórico de recepción vinculada | El generador histórico rechaza _svReadRevision y _svReadOperation de venta. El primer rechazo es el destino 17 de 81. La solicitud y el comprobante válidos no lo corrigen. No ampliar permisos para pasar el caso. |

En 0f20f1b1 se exige al proveedor de OT acreditar entrega, faltante, stock ausente, reversión y auditoría. En 20f403ff se unificó la preparación de pruebas de anulación y se comprobó la conservación del costo histórico y los pagos. Los controles de persistencia local pasaron 63/63. Ver también [admisión por operación](matriz-admision-5d8894cb.md) y [compatibilidad del paquete anterior](revision-7b840e3c.md). No se autoriza la activación de los proveedores experimentales.
