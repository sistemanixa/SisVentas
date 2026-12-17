# SisVentas V4 · correcciones y bloqueos del 17 de diciembre

Revisión inicial `a1d4e456`. Corte para la última regresión local `3f916389`. Los ensayos usaron ventas, pagos, personas y documentos ficticios. La versión publicada y los permisos reales permanecen sin cambios.

## Qué se corrigió

| Circuito | Comprobación | Límite para habilitar |
|---|---|---|
| Compra vinculada | El índice financiero ya está presente antes de preparar la compra. La huella de venta coincide después de preparar, guardar materiales, confirmar, recibir, entregar y revertir. Dos conexiones SQLite utilizan las mismas filas desde que existe la OC. | El proveedor es de prueba. El servicio remoto debe mantener la misma revisión para todos los escritores de ventas, inventario, historial y dependencias financieras. |
| Entrega de OT | En el emulador, reglas `a5af4d9c`, una línea y sin historial inicializado, se confirmaron cuatro entregas y cuatro reversiones. Se recuperaron los ocho acuses perdidos. Hubo veinte rechazos sin cambios, incluidos los cuatro intentos con historial activo. | Con historial activo el SDK directo está bloqueado. El coordinador de ensayo de OT funciona en SQLite. Falta comprobar el servicio con los índices activos y la autoridad efectiva. |
| Domicilio con OT | La edición en una sola operación conserva la sede y actualiza dos OT en el ensayo local. La versión 2 del comprobante verificó cuatro marcas iguales en una prueba técnica del emulador, con lectura independiente y siete controles negativos. | El lote comercial de 34 destinos fue rechazado. El marcador de lista exige una transición de stock que la edición de domicilio no genera. El contrato del historial y el de auditoría requieren un acuerdo de escritura y tiempo común. No se debe generar un movimiento ficticio para salvar la discrepancia. |
| Bajas | En laboratorio se verificaron respaldo separado y reconstrucción en un proceso nuevo, conflicto, revocación, recuperación y reversión neta de entregas. Los casos con custodia rendida o evidencia insuficiente permanecen bloqueados. | Falta un proveedor remoto autorizado que vincule todos los originales, ausencias, documentos compartidos, índices, comprobante y respaldo. No se ejecutó una baja real. |
| Facturación | La revisión `20105e8d` produjo dos paquetes de 134 archivos con 124 módulos laborales y manifiesto idéntico. El puente empaquetado vinculó el comprobante ficticio una vez y rechazó el índice parcial. | Sin emisión ni homologación. El ensayo focal del puente se ejecutó con historial y finanzas desactivados. |
| Navegación | La prueba de Escape conservaba un solo listener por evento. Se corrigió el arnés y pasó 36/36. QA verificó en Chrome que el cambio de sesión de datos retire el editor del Dashboard en `29526ca8`. | La comprobación de Chrome cubre ese caso puntual. |

## Importes y stock

La venta de ensayo es de $242. Con el pago completo queda saldo cero. El caso con pago de $100 mantiene $142 por cobrar. Los índices financieros se comparan contra el original en cada etapa. La recepción parcial deja costo $42 y la completa $44.

| Stock previo | Entrega | Regularización | Stock posterior | Tras deshacer |
|---|---:|---:|---:|---:|
| 5 | 1 | 0 | 4 | 5 |
| 0 | 1 | 1 | 0 | 0 |
| Sin registro | 1 | 1 | 0 | 0 |
| 2 | 3 | 1 | 0 | 2 |

En el ensayo combinado se recibieron una o dos unidades y se entregaron dos. Se regularizó exclusivamente la unidad faltante en el primer caso. Al reiniciar y deshacer, el inventario volvió a una o dos unidades según correspondía. La pérdida de respuesta se comprobó en recepción, entrega y reversión. Si gana la recepción, una entrega preparada sobre la revisión anterior no deja remito. Si gana la entrega, la recepción anterior no se aplica. Una consulta sin evidencia concluyente conserva el intento pendiente.

## Alcance de las ocho discrepancias anteriores

- **Cinco de empaquetado fiscal.** El montaje congelado espera cinco fuentes exactas. Tres difieren en V4. La prueba original pasa en su referencia histórica. La validación vigente se hizo por separado con `scripts/verify-v4-invoice-package.cjs` y `test/fiscal-targeted-relations.test.cjs` apuntando al resultado mediante `SV_V4_VERIFIED_FISCAL`. La huella SHA-256 del manifiesto fue `8805ab24c487045711f5ec474b1de7d083ea548cc8e7457b8004453b879dc94d`.
- **Dos de montaje de bajas.** Las dependencias faltantes de OC y venta quedan en paquetes de 14 y 25 archivos respectivamente. El verificador aislado de V4 conserva 109 archivos y comprueba su identidad completa. Entre los dos últimos conjuntos cambiaron únicamente el emisor, el proyector y el cálculo de proyecciones de Compras.
- **Una de recepción con mapa V3.** La referencia histórica acepta su formato original. El mapa antiguo rechaza `_svReadRevision` y `_svReadOperation` en una venta V4. La recepción coordinada V4 exige y conserva los dos campos. Usar la vía histórica para ese lote continúa descartado.

Para reproducir exclusivamente las comprobaciones históricas se usa `node scripts/verify-v4-reference-contracts.cjs` desde la raíz Git con las entradas privadas locales `SV_PURCHASE_RULES_BASE` y `SV_FISCAL_EFFECTIVE_SOURCE_ROOT`. El verificador exige pruebas idénticas, extrae los archivos en una carpeta temporal y separa los resultados de `57103b46` (1/1) y `b8a19f01` (9/9). No habilita los escritores actuales.

## Coste de la comprobación financiera

Sin índice instalado, el emisor incorpora dos comprobaciones superficiales de ausencia y dos lecturas de cobertura nula. La medición de cuerpos JSON de ese caso pasó de 5.548 a 5.556 bytes, sin contar el transporte ni las comprobaciones superficiales. Con índice, se cotejan cobertura, registro y resumen en cada fase. El proyector comprueba hasta cuatro puntos simultáneos. Ante una discrepancia o fallo espera el grupo en curso y no inicia el siguiente. No se midió latencia de producción.

## Regresión y alcance

En `3f916389` se ejecutaron 29 tandas locales con Node 24.17.0 y concurrencia 2, sobre una exportación de Git. De 2.041 archivos preseleccionados, 1.864 entraron en esta tanda. Los otros 177 quedaron fuera del conjunto automático por su selección para revisión independiente. No se afirma que se ejecutara la puerta completa de publicación.

| Conjunto | Resultado | Observaciones |
|---|---:|---|
| [Regresión de 29 tandas](regresion-3f916389.csv) | 18.098 aprobadas de 18.111 | 0 fallos, 0 cancelaciones, 13 omitidas en esa ejecución. |
| Dashboard | 1/1 | Chrome aislado en `29526ca8`, retiro del editor por cambio de sesión. |
| Metadatos V3 | 3/3 | Base de ensayo `8c0b6b99`, sin alterar permisos. |
| Mapa V3 | 1/1 | Sólo con el materializador histórico indicado arriba. |
| Paquete fiscal congelado | 8/8 omitidas | Forman parte de las nueve pruebas de su referencia histórica. |
| Reapertura y concurrencia adicionales | 46/46 y 51/51 | SQLite, reinicio de proceso, pagos, lectura de bajas e índices. |
| Navegación y otros módulos | 281/281 | Verificación focal antes de la corrida amplia. Los casos se solapan. |

El CSV registra el número de archivos y casos por tanda. La primera huella corresponde a la lista ordenada de rutas de esa ejecución separadas por LF con LF final. La segunda corresponde a los bytes de la salida privada de Node. Las salidas completas y las referencias privadas se mantienen fuera de Git. Las comprobaciones de otras revisiones no se suman al resultado de la regresión.

## Empaquetado de Cuentas e Indumentaria

La prueba de identidad del paquete combinado de 2026 exige 21 fuentes de Cuentas. Nueve cambiaron desde el conjunto de referencia. Se reprodujo el ensamble de 26 archivos directos y cuatro derivados con `312a3b3c`. El verificador anterior continúa rechazando la mezcla con las fuentes actuales. Las pruebas de enlaces temporales se ejecutaron en una copia autorizada de Windows tras el rechazo local por EPERM.

- `37371449` comprueba los 316 módulos JavaScript declarados en Docker, incluidas las hojas sin montar. Se inspeccionaron 963 referencias locales. El archivo HTTP de recursos de empleados no se copia mediante el Dockerfile actual.
- `e85306b8` añade el montaje V4 en memoria con 30 entradas fijadas por huella. La función `assembleV4` devuelve los archivos de ese bloque y declara la activación deshabilitada. Se verifican las dos rutas, el rechazo por autorización y el modo deshabilitado. No se sustituyó el servidor activo.
- 62/62 controles de recursos del personal, incluida la interfaz con transporte de prueba a 390, 768 y 1280. En un recontrol de 14 pruebas, el montaje del servidor usó su almacén real con transporte de ensayo. Ambas rutas respondieron a la lectura autorizada y rechazaron el cambio de permisos durante la lectura sin devolver estado ni escribir. La prueba de interfaz y la de montaje del servidor se realizaron por separado. Falta validar su combinación en el entorno que vaya a publicarse.

En la revisión `39e63237` pasaron 21/21 controles de montaje, dependencias de servidor y compatibilidad de Cuentas e Indumentaria con las entradas correspondientes. Después del corte amplio los cambios quedaron acotados a pruebas, herramienta local de montaje y documentación.

## Decisión de salida

V4 continúa local. El inventario de 45 módulos y 183 operaciones conserva sus 16 complementos. En el registro de operaciones, 69 figuran como mapeadas y 114 como pendientes de clasificación o verificación. El estado de registro no equivale a una tasa de pruebas fallidas. La comprobación de archivos sin conexión dio 452 activos servidos y ningún cambio pendiente de manifiesto. Son comprobaciones de integridad, no acreditan todas las operaciones en Firebase.

Antes de habilitar el circuito completo hacen falta una prueba positiva con el mismo contrato de permisos para domicilio y OT, un proveedor remoto para movimientos y bajas con los índices activos, y comprobar el paquete de servicio y sus consumidores juntos. El ensayo real con Firebase y la homologación fiscal siguen pendientes. No se tocó PP-0203, la instancia 8080, V3 ni producción.
