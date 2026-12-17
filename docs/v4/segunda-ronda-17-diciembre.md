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
