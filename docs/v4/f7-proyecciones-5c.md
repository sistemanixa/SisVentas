# F7 · Proyecciones de Compras de 5c4219c0 y servicio 22f

**Decisión de integración.** Conservar el módulo de navegador generado desde V4 y el compacto 22f por separado. Hay diferencias de ejecución. El paquete supera su prueba de construcción y no acredita equivalencia integral entre servidores. Mantener F7 bloqueado hasta validar el montaje, la autoridad de escritura, las coberturas y el corte de operación.

## Qué se carga y qué se utiliza

- El índice carga `js/core/purchase-canonical-projections.v1.js` y la precaché lo incluye. Publica nueve grupos de funciones. No instala un lector de red por sí solo.
- El controlador de recepción se inicia. Sin `SVReceiptConditionalV4` no se monta la recepción vinculada que llamaría a `projectSale`. La recepción simple tampoco queda disponible. La anulación exige además el proveedor de cancelación. El ensayo local de aprobación queda fuera de la configuración ordinaria.
- Las vistas de Compras sí disponen de una ruta independiente para leer resúmenes autorizados con `SVOperationalReadModel.parseIndex` en `js/modules/purchase-orders.js` y para capturar un original mediante `SVPurchaseCommercial.capture`. El lector paginado de Ventas exige configuración lista, `searchReady`, esquema de búsqueda 1 y cobertura coherente. No se comprobó la configuración externa.
- En Exterior se puede preparar una revisión sin que esto habilite la aplicación de cambios. La simulación de cancelación exige loopback y una opción expresa. No se encontró montaje ordinario de los adaptadores coordinados de acciones de OC ni de OT conjunta en el índice.
- Chrome aislado, capa A67F7CE5, 390 y 1280 px. Se cargaron el módulo regenerado, el escritor 4.0.0 y las dos hojas OT ot3. Sin proveedor, el detalle se abre, explica el bloqueo y no permite registrar. Con un adaptador local y pendiente sintético, Verificar hizo una lectura y mantuvo el intento sin emitir. Service Worker bloqueado en ese ensayo. Registro privado `oc5c/switch.tap`, SHA256 `9cb460144bce789ab37ac3cbf18552134c8bb3d00e9a9ec661295dbd1318278d`.

## Comparación de fuentes

`node scripts/build-purchase-projections.cjs` comprueba las 38 huellas LF y reproduce el módulo de 5c4219c0. SHA256 LF del generado `9ac44cb907ba3f22b9092529165dc137cc8a9675f8ccd7e44ffcfe0f45f67e94`. La prueba anterior identificó tres fuentes de cuentas que faltaba regenerar tras el cambio de sedes. Se incorporaron las tres de e51228a4, sin modificar los controles de prueba.

Frente al árbol reducido de 22f completado con la referencia del 17, 33 fuentes coinciden y cinco difieren. La prueba de igualdad de las 38 sobre ese árbol mixto sigue fallando. Los prefijos indican SHA256 LF.

| Fuente bajo cotizador | 22f | V4 | Consecuencia |
|---|---|---|---|
| labor-guard.js | a1a1cdc6 | 97a61c52 | El generador extrae sólo siete líneas de utilidades. En ambas versiones el fragmento da dcc6eaba. El resto de la autorización y la escritura permanece en servidor. |
| commercial-pages-projections.js | 71041a69 | c1bd5bfe | Las lecturas agrupadas de bajas y el atajo para metadatos no se aplican al cambio de coste o marca de recepción. Ver [condiciones de páginas](f7-paginas-22f.md). |
| commercial-models/sales-search-model.js | 3f8d6a6d | 7c065c03 | Cambia el trigrama preferido para consultar palabras alfabéticas largas, sin cambiar las claves que se escriben ni el filtro final. |
| domain-read-policy.js | de0b6472 | bbedea1e | Se retiró una ruta ajena a Compras. No cambia la política de órdenes ni se amplían permisos sobre ventas, inventario o clientes. |
| client-account-projections.js | 48dd39d8 | 323b0a8c | V4 compara las contribuciones sin depender del orden de las propiedades. Con la indicación de recepción omite trabajo si la contribución normalizada no cambia. 22f no pasa esa indicación. |

Se contrastaron tres filas y seis consultas en RAM. Para Distribuidora el primer trigrama de 22f devolvió tres candidatos y el interno de V4 dos. El resultado en ambos fue V-001. También coincidieron los resultados de Córdoba, Perez, V-001, Rápido y SUR. El lector de navegador coincidió con V4. La muestra no mide coste de red ni acredita todas las páginas de históricos.

En el servicio V4, la indicación de recepción y el control del historial provienen de la función que llama a las proyecciones. En 22f cambia el orden de actualización financiera y no están esos dos controles. Sustituir una sola hoja no reproduce el comportamiento del servicio completo. El proyector interno usa autoridad de servicio y no concede al cliente acceso a los originales.

## Efecto medido en Cuentas

Contraste en memoria de la recepción de una venta por $100, inventario con reservado, historial inactivo. Se midió desde la barrera de recepción hasta completar la proyección con la misma preparación de `purchase-receipt-interleave`. Los GET son lecturas lógicas del ensayo. Los destinos corresponden a Cuentas, no al lote completo.

| Estado anterior | Servicio | GET totales | GET de Cuentas | Destinos de Cuentas | Revisión de Cuentas |
|---|---|---:|---:|---:|---|
| Nombre actualizado | 22f | 100 | 32 | 135 | 1 → 2 |
| Nombre actualizado | V4 completo | 84 | 12 | 0 | 1 → 1 |
| Nombre pendiente | 22f | 100 | 32 | 135 | 1 → 2 |
| Nombre pendiente | V4 completo | 104 | 32 | 135 | 1 → 2 |

La venta conserva 10.000 centavos de saldo en los cuatro casos. Con el nombre pendiente, ambas corrigen la etiqueta. La repetición de emisor y proyector sumó tres lecturas sin escribir. En el caso alineado V4 evita 20 lecturas de Cuentas, ocho de ellas de integrantes. El total baja 16 porque el servicio completo tiene otras verificaciones. La revisión de Cuentas no equivale a la de páginas.

Cambiar sólo `client-account-projections.js` en el doble de 22f dejó 100 lecturas totales en ambos casos. Al pasar también la indicación de recepción en memoria se observaron 80 y 100. El módulo generado para navegador no envía esa indicación. No extrapolar la optimización al paquete que sirve el usuario.

En el ensayo separado de inventario limpio con historial, V4 íntegro registró 102 y 124 lecturas. El compacto 22f rechazó los dos casos antes de proyectar. El cruce comunicado por Coordinación queda en 456/458 y el contraste de huellas del árbol mixto en 37/38. No retirar controles ni sustituir archivos para presentar esos resultados como aprobación.

Conservar los dos artefactos identificados y los bloqueos de [autoridad](autoridad-recepcion-85ee.md) y [conciliación](conciliacion-exterior-22f-23.md). Estas pruebas no autorizan regenerar índices, desplegar ni activar la recepción.
