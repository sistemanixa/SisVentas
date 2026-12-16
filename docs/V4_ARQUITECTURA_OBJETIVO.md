# Arquitectura objetivo y plan de ejecución de SisVentas V4

Corte local del 15/12/2026 sobre codex/v4, base 41bfd39b. [Directiva completa](V4_DIRECTIVA.md) · [Plan vigente](V4.md) · [Matriz de 183 operaciones](V4_MATRIZ_41bfd39b.md) · [Mapa del código](V4_OPERATION_MAP.md) · [Revisión del servidor](V4_REVISION_SERVIDOR.md) · [Aceptación](V4_PENDING_CASES.md).

## Cómo decidir un circuito

Primero definir qué obtiene el operador con una acción, quién usa ese resultado y qué se perdería al quitarla. Clasificar la función como conservar, simplificar, rediseñar, unificar, eliminar o consultar al titular. Documentar la necesidad antes de trasladar código. Si dos recorridos tienen el mismo efecto, elegir un único responsable de la escritura. Una opción de laboratorio no constituye un segundo camino automático de producción.

La matriz verifica 183 identificadores en 45 módulos. Describe el tramo localizado, no el uso efectivo. Hay 20 locales (A), 56 Firebase directos (B), 15 con procesamiento posterior (C), 59 comandos (D), 31 servicios esenciales o integraciones (E) y dos lectores por identificar. Hay 23 recorridos condicionales incluidos. Revisar también cada formulario, apertura, importador, escucha, tarea y evento ausente del registro. Una etiqueta D o E requiere justificación individual para continuar.

| Fase | Trabajo y condición de salida | Estado |
|---|---|---|
| 1 | Inventariar y comparar Productos y Presupuestos. Verificar uso, rutas condicionales y lectores de Procesos y Tareas | Base estática y medición local disponibles |
| 2 | Recibir una compra con un solo gesto, verificar costo, concurrencia, recuperación y admisión real en emulador | Parcial. Bloquea el rechazo del lote |
| 3 | Consolidar inventario, compras nacionales y Exterior, ventas y OT. Probar última unidad, fracción, devolución y anulación cruzadas | Ensayos aislados |
| 4 | Clientes, presupuestos, catálogo, productos y proveedores. Probar baja, reactivación, eliminación íntegra y edición concurrente | Pendiente eliminación atómica |
| 5 | Cuentas, caja, cobros, gastos, comisiones y liquidaciones. Dos operadores, reinicio y comprobación contable exacta | Parcial |
| 6 | Agenda, administración, soporte, informes, automatizaciones y restantes módulos. Verificar roles y consumidores indirectos | Por completar |
| 7 | Retirar duplicados con evidencia de ausencia de consumidores y comparar reposo, transferencia y mantenimiento | Inventario preliminar |
| 8 | Ejecutar aceptación conjunta, desconexión, migración, restauración y reversión en entorno aislado | Pendiente |

Los trabajos independientes continúan. Reutilizar únicamente mecanismos que ya probaron su ventaja y su integridad.

## Referencias y disponibilidad sin conexión

Con 20.000 productos ficticios en Node, la mediana de 11 búsquedas con datos en memoria fue de 21,51 ms en V3.24.3 (3fbf097c) y 24,61 ms en V4 para renderTablaProductos. En _renderDropGlobal de Presupuestos fue de 26,34 y 24,36 ms respectivamente. Ambas devolvieron 953 y 80 coincidencias. Conservar la búsqueda local y selección inmediata. Productos aún debe recuperar la diferencia. Falta medir pintura, descarga, fotografías, memoria y dispositivos reales.

| Situación | Comportamiento objetivo y prueba pendiente |
|---|---|
| Primer arranque y reapertura | Distinguir activos del Service Worker, datos en memoria y persistencia de negocio en IndexedDB. Medir frío y caliente por separado. Cargar miniaturas visibles y original al abrir. |
| Horas abiertas, recarga, cierre y arranque sin red | Reutilizar datos autorizados vigentes. Probar volumen, cuota y caducidad. Productos sólo tiene búsqueda acreditada con datos cargados. No garantizar catálogo desde cero sin conexión. |
| Pérdida y retorno de red | Conservar edición local identificada, marcar pendiente, comprobar resultado por ID y comparar la base antes de sincronizar. Preservar conflictos para elección explícita. |
| Otro dispositivo o cambio de identidad | Invalidar por evento. Aislar empresa, base, UID, rol y revisión de permisos. Desconectar escuchas y descartar respuestas tardías. Ocultar información anterior mientras se valida. |

## Primer circuito de referencia · recepción parcial

**Decisión funcional**. Simplificar. El operador selecciona renglones, cantidades y costos una vez. El formulario conserva el borrador hasta conocer el resultado. Un recibo comercial válido permite indicar compra registrada. Si los informes están pendientes, mostrar «Actualizando» y retirar filas y saldos viejos. Si falta el acuse, ofrecer Verificar sobre la misma operación. Nunca convertir una aprobación técnica en una compra confirmada.

**Recorrido observado**. purchase-orders → purchase-commercial y purchase-approved-writes → solicitud SDK → purchase-commercial-issuer → purchase-business-planner → purchase-commercial-request y purchase-receipt-plan → materialización y aprobación → lote SDK de purchase-approved-wire → recibo y evento → proyector. La instalación aprobada de laboratorio difiere del arranque general. La pantalla conoce la selección, el emisor controla identidad, permisos, originales y vigencia. El lote debe confirmar orden, cantidades, saldos, costos afectados, revisiones, recibo y señal durable de trabajo pendiente en conjunto. Confirmación y publicación de informes todavía están acopladas en parte de la interfaz.

| Alternativa del caso | Evidencia | Decisión provisional |
|---|---|---|
| A. Solicitud y aprobación vigentes | Recuperación demostrada en memoria. En emulador FULL3 3755e7b9 rechazó tanto simple como vinculada, cero commits | Mantener como control para comparar. Diagnosticar la decisión efectiva sin debilitar permisos |
| B. SDK directo condicionado | Falta un proveedor instalado que verifique al escribir todas las dependencias, también las ausencias | Preferir si demuestra las mismas garantías sin exclusión global ni transacción de raíz |
| C. Un comando comercial pequeño | Intención de 361 bytes frente a plan de 4.160 en memoria para una orden simple. El servicio aún debe reconstruir y validar. Sin endpoint activo acreditado | Comparar reutilizando el plan existente. Exigir menor costo total y confirmación indivisible antes de elegir |

### Bloqueos y consecuencias

| Recurso | Estado y criterio |
|---|---|
| Orden | Preservar original completo y claves de todos los renglones. Una orden modificada requiere revisión. |
| Inventario | Consultar una vez por SKU recibido en la preparación. Revalidar al confirmar. Una modificación ajena debe sobrevivir y una del mismo saldo debe detener el plan obsoleto. |
| Venta y lista vinculadas | Conservar huellas y costos históricos. Verificar interferencias con recepción, entrega, edición y reversa. No usar sólo la revisión física para cubrir enCompra. |
| Emisor y proyector | Hay comprobaciones globales de pendientes y guard compartido. El lease experimental pertenece a otro recorrido. No sumar ambos ni eliminar protección sin probar escritores concurrentes. |
| Pantalla e informes | Separar las llamadas ready de la verificación final de identidad. Acotar la invalidación general por dominio sólo cuando se acredite cada lector. Medir trabajo retenido y costo en reposo. |

### Cambio probado en la preparación

Antes se consultaban todos los productos en serie. Ahora se validan las claves de toda la orden, se deduplican los productos recibidos y se leen en grupos de hasta cuatro. Un error espera al resto del grupo y evita iniciar otro. El cambio se limita a recepción. Anulación, modificación y conciliación mantienen sus dependencias.

Ejecutar `node scripts/v4-receipt-benchmark.cjs` con Node 22. Para comparar, usar el mismo script con el módulo original de 41bfd39b en copia aislada. Son 30 muestras por variante y versión, con temporizador sintético de 2 ms por lectura sujeto a la resolución del sistema. Bytes de JSON leído, sin cabeceras. Tiempos en ms del plan únicamente.

| Dos renglones de cien | Lecturas | Bytes | P50 antes → después | P95 antes → después | Destinos iguales |
|---|---:|---:|---:|---:|---:|
| Dos productos | 101 → 3 | 14.711 → 9.909 | 1.597,41 → 31,58 | 1.603,80 → 32,51 | 55 |
| Mismo producto | 100 → 2 | 14.661 → 9.859 | 1.581,43 → 31,48 | 1.588,27 → 32,42 | 45 |

Las huellas SHA-256 de registros y destinos coincidieron en ambos pares. En 14 recorridos independientes del flujo con almacén simulado, la simple completa mantuvo 82 GET y la vinculada 154. Con un producto recibido y otro pendiente bajaron de 84 a 82 y de 156 a 154. Se evita una consulta en planificación y otra en comprobación previa. El proyector sigue igual. El saldo ajeno concurrente de 17 se conservó al confirmar el recibido. La carrera sobre el recibido mantuvo 17 y bloqueó la escritura obsoleta. En el recorrido comercial de cien productos distintos sin venta, desde solicitud hasta proyección, los GET simulados bajaron de 284 a 88 (196 menos, 69 %). Los GET de originales de inventario bajaron de 204 a 8. En ambos casos el costo recibido fue 40 y el último saldo quedó en 11. Reproducir con test/v4-partial-receipt.test.cjs y la opción hundred del helper purchase-receipt-interleave, contando f.requests de método GET antes de replay. Queda validar con el SDK y el emulador. Ningún tiempo sintético acredita latencia de Firebase.

## Continuidad, aceptación y reversión

- Stock general único. enCompra informa el pendiente. Sin reservas automáticas ni asignación física a venta. Custodia, entrega, retorno y reversa una vez. Exterior conserva Finalizar conjunto sin Separar. Aceptar coma o punto y hasta dos decimales donde corresponda, sólo enteros para Unidad. Conservar importes acordados, comisiones, ventas, pagos e históricos.
- Clientes mantiene baja reversible y eliminación definitiva sólo administrativa con confirmación de alcance. El borrado secuencial de 41bfd39b puede quedar parcial. Exigir cobertura completa y una operación indivisible que rechace vínculos nuevos antes de habilitar el cambio. Probar con datos ficticios. Definir el tratamiento de documentos compartidos antes de cualquier eliminación irreversible.
- Por circuito registrar la trazabilidad de las secciones 4 y 19 de la directiva, evidencia, responsable, revisión y siguiente prueba. Separar resultado en memoria, navegador, emulador e integración completa. Preservar fallos y justificar omisiones. No extrapolar un éxito de pantalla al servidor.
- Medir P50 y P95, llamadas, bytes, esperas, bloqueos, memoria, reposo y escrituras bajo doble acción, dos usuarios, revocación y pérdida de acuse. Metas de navegación caliente <300 ms, apertura habitual <500 ms, guardado simple <1 s y complejo <2 s cuando sea viable.
- Antes del corte ensayar respaldo y restauración en copia ficticia, listar registros incompatibles y preparar migración repetible. Conciliar cantidades, importes, IDs y revisiones antes y después. Pausar escritores incompatibles, resolver intentos en vuelo y validar un único responsable por operación. Ante divergencia, detener escrituras, conservar recibos, reconciliar cambios y restaurar el conjunto compatible verificado. No reproducir movimientos para recomponer informes.
- Retirar código sólo tras verificar consumidores, dependencias de pruebas e imagen elegida. Mantener V3.24.3 independiente. La salida única v4.0.0 requiere suite vigente, aceptación integral local y autorización explícita. Sin publicación ni datos reales en esta etapa.

## Recepción vinculada y cuenta corriente · revisión de 88cc4983

El ejemplo inicial corrige también «Sin cliente» a «Cliente ficticio». En ese caso corresponde actualizar la cuenta y se mantienen 154 GET simulados, 100 posteriores al guardado y 32 de cuentas. Con el nombre ya correcto, el comparador detectaba como cambios colecciones vacías y valores nulos que no persisten en RTDB. Eso modificaba revisiones pese a conservar saldo y movimientos.

Para recepción, tras resolver identidad, dependencias y aportes, se compara la contribución completa de venta en su representación persistible. Sólo si permanece idéntica se evita reconstruir sus miembros y saldos. No alcanza con comparar deuda ni se omiten pagos. En la variante alineada, GET totales 154 → 134, posteriores 100 → 80 y de cuentas 32 → 12. Las doce lecturas conservan la comprobación inicial y final. La prueba test/v4-receipt-account-equivalence.test.cjs cubre ambas variantes, historial, saldo, revisión, repetición y disponibilidad.

Por separado, al verificar sin descriptor pendiente se evita una consulta de protocolo. En la secuencia verificar, capturar y enviar se midieron 4 → 3 lecturas SDK y tres comprobaciones de identidad en ambos casos (test/receipt-ready-count.test.cjs). No sumar estos contadores a los GET del servicio. Persisten las comprobaciones de protocolo en captura, envío y recuperación efectiva. Los resultados son de memoria y no acreditan admisión en emulador.
