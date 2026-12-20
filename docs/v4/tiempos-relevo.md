# Recorridos diarios de V4 · 20 de diciembre

Corte de interfaz 61a48cc3. El ensayo de cobro en dos viajes usó d56bb2a6. Desde c0e20b95 se exige consultar la capacidad previa para convivir con el servicio anterior. El ahorro de ese viaje queda fuera del perfil entregado. Si falta recuperación v1 se bloquea el envío. Las comparaciones corresponden al cambio aislado en cada recorrido. Datos ficticios, reloj local y sin demoras de red añadidas. Los tiempos están en milisegundos. Cada fila conserva el mismo punto final en ambas mediciones. Una tanda interna agrupa trabajo concurrente y no representa un viaje del navegador. No sumar estos tiempos ni extrapolarlos a la instalación comercial.

| Recorrido y punto final | Antes → después | Cambio de trabajo |
| --- | --- | --- |
| Alta manual de OC, aviso | 51,10 → 43,75 | GET internos 102 → 84, tandas 102 → 61 |
| Recepción libre, aviso | 27,49 → 26,07 | 78 GET, tandas 78 → 56 |
| Recepción vinculada, aviso | 166,36 → 165,60 | 154 GET, tandas 148 → 99 |
| Presupuesto a venta, detalle | 15,19 → 12,95 | SDK 12 → 11, cuatro solicitudes HTTP |
| Retorno inmediato a presupuesto | 9,98 → 8,65 | SDK 2 → 0, dos solicitudes HTTP |
| Cobro experimental, comprobante | 126,575 → 118,615 | Se comprueba la versión en el propio envío |
| Mismo cobro, saldo en HTML | 128,916 → 121,252 | Viajes 3 → 2, un POST y un GET de historial, una escritura |
| Entrega OT de una fila entre dos, aviso | 7,816 → 8,221 | Solicitudes internas 79 → 77, tandas 53 → 42, tres viajes de cliente |
| Búsqueda en 5.000 productos | 33 → 16,5 | Normalizaciones 45.001 → 10.001 |
| Ficha de producto | 16,6 → 16,6 | Cálculos locales de saldo 2 → 1 |
| Apertura de Clientes | 76,9 → 77,0 | Sin mejora temporal observada |
| Desactivación visible de cliente | 150,9 → 135,4 | Solicitudes 12 → 9 |

Compras usa Node 24 y DOM de prueba, puerto aprobado de laboratorio y servicio reducido 22f con cambio 4620544A. Se midieron cinco muestras por caso desde guardar, sin incluir apertura. El SDK registra la solicitud y aplica una vez el lote aprobado. El servicio aprueba y proyecta. La prueba no habilita la recepción en el navegador de una instalación sin proveedor compatible.

La conversión y el retorno usan ocho muestras de controladores en memoria. La reutilización del original para volver dura como máximo 15 segundos, se consume una vez y conserva la comparación de versiones. En el GET individual de presupuesto se mantienen siete lecturas y bajan de cinco a cuatro etapas. El tiempo de servicio aislado pasó de 0,059 a 0,077 ms.

Cobro y OT usan cinco pares alternados en memoria. Cobro registró 30 y dejó saldo 70 en ambas proyecciones. Requiere el servicio con PAYMENT_RECEIPT_VIEW_V1 y cobro habilitado. La consulta del intento queda para recuperación. OT conserva la prueba de existencias y la revisión final. La reducción de tandas de OT no produjo una mejora temporal local.

Productos y Clientes se midieron en Chrome aislado. Productos usa cinco muestras y Clientes un recorrido. Al volver a Ventas con sólo esa fuente diferida, el cliente dejó de pedir Presupuestos y pasó de dos consultas a una. Esto último se verificó hasta el callback en memoria, sin medir pintura.

## Apertura y detalle

Chrome aislado en escritorio de 1280 px con perfil administrativo. Desde navegación hasta lista visible y preparada, Presupuestos bajó de 81,8 a 68,4 ms. Ventas pasó de 135,3 a 135,8 ms con fuentes aún pendientes. Se conservaron las solicitudes y no hubo escrituras. Al medir sólo la apertura con todas las fuentes listas en cinco muestras, Ventas pasó de 31,7 a 16,7 ms y Presupuestos de 31,1 a 16,7 ms. Se omitió una demora fija de 30 ms únicamente cuando las fuentes estaban listas.

En el servicio, con 502 ventas visibles, el listado pasó de 0,970 a 0,818 ms en memoria. El resultado fue idéntico y se mantuvieron las ocho lecturas. En el compacto, el historial después de cobrar redujo de 15 a 14 los GET internos y de 2.408 a 1.980 los bytes de originales autorizados. Desde pedir el historial hasta mostrar el saldo pasó de 2,915 a 2,538 ms. El recorrido experimental completo de guardar a saldo pasó de 116,404 a 118,018 ms. Son cinco pares distintos de los del ensayo de cobro de la tabla.

## Límites de la entrega

La [matriz de relevo](matriz-relevo-12h.md) conserva las condiciones de salida. La escritura independiente de cada línea de recepción exige otro contrato de aprobación y proyección. No se cambiaron reglas ni se activaron servicios. El servicio reducido y el árbol de desarrollo tienen fuentes distintas. Para repetir la composición hay que usar las huellas del manifiesto de la pareja local.
