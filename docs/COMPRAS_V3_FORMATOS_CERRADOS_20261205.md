# Compras V3: formatos cerrados candidatos

## Alcance

Builders locales sobre Rules efectivas 8c0b; no activación remota. MaterialShape 43df y SimulatorDTO 18e6 se traducen a hojas escalares, tipos y rutas finitas. El agrupador reutiliza los bindings existentes; no agrega autorización de escritura sobre contenedores. Conserva recibo nuevo, pruebas de target y record, rutas y slots exactos, pausa de escritores legacy y restricción final del servicio.

El archivo del simulador admite versiones 5/6 y shippingUSD histórico; el simulador activo conserva versión 6 y no admite ese alias. El resumen usa exclusivamente los campos de OperationalModel: no recibe archivos ni snapshots por extensión. Se agregan seis hojas de auditoría de cotización local y precondiciones escalares de catálogo/configuración verificadas en los productores. Las precondiciones no conceden escritura en catálogo ni configuración.

Las barreras de separación estrechan escritores legacy y validan materialización en la prueba central de cada record. Impiden consumir otra base y modificar el padre mientras todavía tiene referencias. **Estas barreras sólo tienen pruebas Node en este checkpoint; falta la validación nativa de separación y sus adversarios.**

## Evidencia

- JSON final privado `final-rules-v3-closed-shapes-catalog-audit-map.private.json`: SHA256 `39bc84718e335155a8e9f279a775238c7f6eb17d33df84d10d47ee32db6d9e91`, 9.525.366 bytes. Composición V3 y después Service.build. No es una configuración activada.
- 15/15 Node: formatos escalares, conservación de bindings, equivalencia de 33 patrones particionados con la unión completa y barreras de separación. Sin omisiones.
- 15/15 nativas sobre el JSON final: archivo permitido, borrado escalar permitido, auditoría de cancelación en mapa; rechazo de objeto/borrado de contenedor, tipo/hash inválidos, alias activo, profundidad incorrecta, proveedor fuera de cota, clave reservada y escritura ajena por resumen. 34.484 s; Java cerrado.
- Candidata previa 206d: 38/38 V3 nativas, incluida operación positiva de cuatro dominios, totalidad de pruebas, concurrencia y replay. No presentar esa corrida como prueba del delta posterior.
- Capturas originales ficticias de prepare-sale y cancel-preparation: ambas aceptadas con todas las validaciones en 3d729. Sólo se renovó el TTL de la aprobación al reproducir; no se modificaron originales ni el patch de negocio. Aún no equivale a repetir la cadena completa del servidor sobre el JSON final.

## Rojos conservados y límites

El primer patrón global no pudo determinizarse en RTDB. Se particionó su misma unión finita; no se amplió el lenguaje. La primera cadena real con 206d terminó 1 PASS/2 FAIL: preparación y cancelación rechazadas. El negativo de concurrencia de esa corrida no acredita seguridad por sí solo porque su control positivo falló. La bisección quitando validaciones de fuentes siguió rechazando; se descartó esa hipótesis. La causa común estaba en precondiciones escalares de catálogo fuera del enum; cancelación además emitía seis hojas de auditoría no contempladas. Se corrigieron rutas exactas y se conservaron los controles.

Pendientes: cadena completa RAW/SDK/proyección sobre el freeze final; adversarios nativos de referencias y materialización; compatibilidad schema1 joint/list-edit/stock con las nuevas barreras; ampliación finita de recuperación histórica desde LegacyJournalShape. Los grants históricos todavía no están incluidos. No se acredita TODO Compras ni se habilita la ventana del titular mediante estas pruebas. Producción, Hosting, datos reales y puertos 8765/8766 no fueron modificados.
