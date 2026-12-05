# Compras directo Firebase: validación de la candidata

**No lista para publicación ni para datos reales.** Base externa conservada: main dd5022b4, web 3.23.7, backend 259 y reglas 8c0b. Los ensayos usan emulador, identidad ficticia y reconstrucción local del backend; no acreditan Google, IAM ni una imagen remota desplegada.

| Recorrido | Evidencia acreditada | Pendiente |
|---|---|---|
| Recibir, conciliar costos, anular compra recibida | Pipeline RAW real y navegador 390/1280, cinco pruebas aprobadas; espera proyección y un solo efecto SDK | Repetir en composición final |
| Compra manual, recepción a stock, conciliación, anulación | Nativa de cuatro operaciones y mantenimiento de seis operaciones SDK aprobados, 105 módulos RAW | Clics del formulario manual y composición final |
| Preparación local y exterior, confirmar, recibir y cerrar | Dos nativas aprobadas, cuatro efectos SDK cada una, 107 módulos RAW; costos finales 22 y 2210 ficticios, venta total y responsable intactos | UI completa y composición final |
| Preparar desde venta | Ensamblador y referencias probados en Node | Faltan hojas canónicas de la lista nueva en Rules y nativa |
| Reunir, editar lista y crear preparación vacía | Ensayos anteriores del peer y modelos | Composición final y nuevos adversarios de auditoría en revisión |
| Separar y materializar | DTO cerrado integrado, circuito Node hasta recibir ambas compras y replay; barrera con Guard real | Admisión de hojas, protección autoritativa del origen y nativa completa |
| Recuperar diario histórico parcial | Siete casos del modelo; nueve casos del ensamblador incluyen stock A ya aplicado y B faltante | Admisión de archivo histórico, nativa y UI |
| Reingreso tras ACK incierto | Cinco pruebas del wrapper con transporte controlado; replay/resolución del emisor | Repetir usando UI, SDK y worker de la composición final |

Los rojos se conservan en los logs privados: límite de reglas, regex incompatible, rutas faltantes, listener antes de aprobación inexistente, arnés compat `ref('')`, fixture sin backlinks y bloqueo heredado de `ordenesIds`. Los diagnósticos que refrescaron una aprobación con TTL de una hora son inválidos: la autoridad limita 60 segundos. No se usan para atribuir causas.

La recuperación parcial conserva la identidad del remito histórico y sólo deriva efectos faltantes cuya preimagen y marcador se pueden demostrar. La generación parcial, efectos exteriores sin evidencia e inventario compartido ambiguo permanecen bloqueados con revisión explícita. No se fabrican recibos ni se repite stock para desbloquearlos.

El preview nuevo es exclusivamente loopback y ficticio. Extrae las funciones canónicas del bundle activo para mostrar costos, ingresos, dólar y proveedores; las comprobaciones VM no sustituyen Chrome. El servidor aún no se ha anunciado como usable ni se han recargado las ventanas 8765/8766.

Falta ejecutar la puerta vigente sobre el freeze final. Las suites focales y nativas de etapas anteriores no se presentan como una puerta completa de esta composición.

Actualización del checkpoint: maintenance + pipeline/browser sobre D646 pasó 6/6; los dos viewports no son dos pruebas de todos los formularios. Preview readonly con Sim real, diálogo, Tab, Enter en Cancelar, retorno de foco/scroll e idle500ms pasó 1 nativa en18.685s. La inspección detectó y corrigió header/ganancias superpuestos en390; los cálculos no cambiaron. Campos nuevos y trial de escritura siguen pendientes.

El archivo de simulaciones acepta estructura finita5/6 sin convertir el histórico: parámetros/complete ausentes se agregan sólo a una vista temporal para validación, no al original. El alias histórico shippingUSD conserva su base y precisión, se valida aparte y sólo necesita admisión en el archivo. Los campos desconocidos o de forma inválida generan revisión409 antes de aprobar, en vez de un commit incierto.53/53 focales archivo/cancelación aprobadas.
# Recontrol de modelos cerrados y composición RAW

El recontrol conjunto de archivo histórico, cancelación e inputs, separación y recuperación pasó 66/66, sin omisiones. Log privado: `root-closed-shapes-recheck.private.log`. Sintaxis de los 36 archivos JavaScript modificados/nuevos y `git diff --check` aprobados.

La regresión nativa del RAW nuevo con RulesD56 pasó 6/6, sin omisiones, en38.774s: mantenimiento con6 commitsSDK y pipeline real de recibo/conciliación/anulación con Chrome390/1280.105/106 módulos cargados exclusivamente del RAW. Log `root-closed-shapes-baseline-native.private.log`; sesión85093 cerrada. No acredita aún los nuevos grants de Material/Simulator/archivo. La auditoría paralela detectó stock elegido sólo en simulador pero no en material: se asignó corrección aislada de CancelInput/Plan; hasta su incorporación no se declara cancelación completa.

Se incorporó después la corrección289cf542 como367931a8: las elecciones de stock del material y del simulador se verifican en conjunto, leyendo inventario puntual y vinculando ausencias por CAS. El recontrol combinado pasó69/69; nativa específica de reserva aparecida después de aprobar está preparada, pendiente de Rules nuevas.

Revisión de acciones visibles: separar/cerrar no tenían botón en preparación moderna, la verificación de ACK incierto quedaba detrás del modal y la confirmación preguntaba después de guardar. UI57776460 integrada comof1f5cc79, con consentimiento anterior al guardado, acciones y recuperación visibles. AdaptaciónRoot del contexto y lectura autorizada independiente del protocolo de escritura:28/28 Node aprobadas; falta ensayo de clics y composición nativa. Los tests de rechazo exigen aprobación todavía vigente y ausencia de recibo/intención/active nuevos para evitar falsos verdes por expiración.

Recontrol amplio de27 archivos de modelos:211PASS/0FAIL/1skip condicional por archivo ficticio; el módulo condicionado se repitió con su fixture real del ensamblador y pasó15/15 sin omisiones. No es la puerta general vigente.

Se generó la carpeta privada nueva `purchase-v3-closed-shapes-raw-20261205` sobre la reconstrucción efectiva259, comprobando las siete hojas de la revisión. Incluye los modelos y shapes actuales; la generación no ejecuta operaciones ni acredita por sí sola la integración nativa. Las Rules de Material/Simulator/archivo siguen en composición por presupuesto de tamaño. No se modificaron producción, Hosting, Rules remotas ni ventanas8765/8766.
