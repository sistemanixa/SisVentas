# Recuperación histórica: admisión candidata, no validada nativamente

Este incremento es posterior al checkpoint 4111f0fc y al JSON 39bc probado. No reemplaza esa evidencia ni está activado.

## Formato y autoridad

Se reutiliza LegacyJournalShape de Empleado 2 hasta 914d7bb7, con baseline.items/codes, foto y enlace de los renglones históricos constatados. Sus cinco variantes producen únicamente descriptores de hojas. Se incorporan copias idénticas del módulo y de SimulatorArchiveShape para cerrar dependencias del generador; no se modificó el código del otro chat.

Los archivos permiten sólo creación de hojas antes inexistentes. Los diarios pendientes permiten únicamente borrar hojas escalares existentes. Se conserva la prohibición de borrar un objeto a través de un permiso escalar. No se añaden escrituras de contenedores. El marcador de resumen recepcionPendiente permite exclusivamente true hacia ausencia; no se concede esa ruta como escalar en el original. El timestamp actualizadoEn de inventario tiene tipo entero positivo y no se replica en su resumen.

Se agregan las tres rutas de recibo constatadas: fecha ISO, código no vacío y costo unitario presupuestado no negativo. Los límites de índices distinguen movimientos, pasos, proveedores y arrays del simulador. Los patrones se particionan por la firma exacta de sus segmentos dinámicos y después por longitud; conservan la misma unión finita, sin comodines abiertos.

## Evidencia y estado

- 23/23 pruebas Node, sin omisiones: equivalencia de patrones, modos create/delete, marcador true→ausencia, límites de arrays, tipos y barreras de separación.
- El manifiesto ficticio de siete filas restantes de recuperación de recibo está completamente incluido en el enum. No sustituye una escritura SDK nativa.
- Candidato privado final-rules-v3-legacy-dynamic-shapes.private.json: SHA256 d72cf89b685ead3a3d13e5eb11185c9f73a58b6d0c3f691249215f816cfbb9dc; 10.305.826 bytes, margen 179.934; 115 patrones, máximo 2.233 caracteres.
- La variante anterior 274487 (partición sólo por longitud) tuvo dos fallos de setup PUTRules al plazo original de 60 segundos. Ningún caso funcional llegó a ejecutarse. La primera coincidió con cálculo Node propio; la segunda no tuvo otros cálculos propios, pero no se atribuye causa definitiva sin confirmar exclusión entre chats.
- El intento del nuevo diseño d72cf también agotó setup; se descubrió superposición con una secuencia Java de Root. Ese resultado no se presenta como ensayo aislado. Se conservaron logs y no se amplió el plazo ni se retiró una validación.

Falta compilar y ejecutar esta candidata en exclusión real y recorrer el circuito completo emisor→SDK→proyección de recuperación. El test nativo extendido incluye los controles de archivo/pending y referencias, pero los casos nuevos todavía no tienen resultado nativo. Antes del siguiente intento ambos chats deben confirmar cierre y usar una traba de sistema compartida. Ningún cambio remoto, de Hosting, ventanas del titular ni datos reales corresponde a este checkpoint.
