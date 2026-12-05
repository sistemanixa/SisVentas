# Compras directo Firebase: validación de la candidata

**No lista para publicación ni para datos reales.** Base externa conservada: main dd5022b4, web 3.23.7, backend 259 y reglas 8c0b. Los ensayos usan emulador, identidad ficticia y reconstrucción local del backend; no acreditan Google, IAM ni una imagen remota desplegada.

| Recorrido | Evidencia acreditada | Pendiente |
|---|---|---|
| Recibir, conciliar costos, anular compra recibida | Pipeline RAW real y navegador 390/1280, cinco pruebas aprobadas; espera proyección y un solo efecto SDK | Repetir en composición final |
| Compra manual, recepción a stock, conciliación, anulación | Una nativa con cuatro operaciones aprobadas, 105 módulos RAW | Edición, envío, cancelación del pendiente y borrado tienen nuevo ensayo todavía sin ejecutar |
| Preparación local y exterior, confirmar, recibir y cerrar | Dos nativas aprobadas, cuatro efectos SDK cada una, 107 módulos RAW; costos finales 22 y 2210 ficticios, venta total y responsable intactos | UI completa y composición final |
| Preparar desde venta | Ensamblador y referencias probados en Node | Faltan hojas canónicas de la lista nueva en Rules y nativa |
| Reunir, editar lista y crear preparación vacía | Ensayos anteriores del peer y modelos | Composición final y nuevos adversarios de auditoría en revisión |
| Separar y materializar | Modelo y ensamblador puros; barrera de referencias y prueba con Guard real | DTO cerrado, admisión de hojas, protección del origen y nativa completa |
| Recuperar diario histórico parcial | Siete casos del modelo; nueve casos del ensamblador incluyen stock A ya aplicado y B faltante | Admisión de archivo histórico, nativa y UI |
| Reingreso tras ACK incierto | Cinco pruebas del wrapper con transporte controlado; replay/resolución del emisor | Repetir usando UI, SDK y worker de la composición final |

Los rojos se conservan en los logs privados: límite de reglas, regex incompatible, rutas faltantes, listener antes de aprobación inexistente, arnés compat `ref('')`, fixture sin backlinks y bloqueo heredado de `ordenesIds`. Los diagnósticos que refrescaron una aprobación con TTL de una hora son inválidos: la autoridad limita 60 segundos. No se usan para atribuir causas.

La recuperación parcial conserva la identidad del remito histórico y sólo deriva efectos faltantes cuya preimagen y marcador se pueden demostrar. La generación parcial, efectos exteriores sin evidencia e inventario compartido ambiguo permanecen bloqueados con revisión explícita. No se fabrican recibos ni se repite stock para desbloquearlos.

El preview nuevo es exclusivamente loopback y ficticio. Extrae las funciones canónicas del bundle activo para mostrar costos, ingresos, dólar y proveedores; las comprobaciones VM no sustituyen Chrome. El servidor aún no se ha anunciado como usable ni se han recargado las ventanas 8765/8766.

Falta ejecutar la puerta vigente sobre el freeze final. Las suites focales y nativas de etapas anteriores no se presentan como una puerta completa de esta composición.
