# Factoring conservador de hojas aprobadas

La candidata reduce duplicación de expresiones, sin crear rutas, cambiar tipos locales ni conceder escrituras en padres. El JSON completo baja de 9588354 a 8487087 bytes, ahorro de 1101267 bytes. Artefacto privado `final-rules-v3-factored-leaf.private.json`, SHA256 `d56d030633fff1340fe7dce1e720d6340fa0b59132a53234302a3e114b39e6f0`. No fue activado.

Cada hoja mantiene el op del marcador NUEVO, ausencia del recibo ANTERIOR, recibo NUEVO `committed:true`, slot de lookup, igualdad de la ruta física con el target, prueba escalar verdadera y prueba del registro. También conserva igualdad de presencia y valor entre lookup y target. Los `TYPE_RULES` locales y la doble pausa de fuentes permanecen intactos.

La simplificación tiene estas condiciones explícitas:

1. El recibo positivo es nuevo. No hay `.write` en un ancestro que conceda su creación: la raíz carece de grant y el padre de recibos tiene `.write:false`.
2. La admisión positiva del recibo mantiene intactos identidad, esquema de aprobación, actor/op, vigencia, permisos, fence y envelope. La resolución técnica sólo autoriza un recibo negativo, que no satisface `committed:true`.
3. Las pruebas NUEVAS del recibo validan cada ruta escalar física, valor o ausencia, y sus cadenas completas. Como la hoja conserva su igualdad exacta de ruta y slot, la prueba no puede reutilizarse para otra ruta. Por ello se retiran de la hoja los duplicados de auth/esquema/actor/op y del chequeo de valor/escalar, que siguen obligatorios en recibo y prueba.
4. La prueba de registro continúa exigida en la hoja. No se cambian las autoridades del emisor ni del proyector.

Comparación estructural contra el freeze anterior: mismas claves y rutas, 212 lecturas idénticas y metadatos/recibos/pruebas íntegramente idénticos. Cambian únicamente 349 expresiones `.write` de hojas existentes y 110 `.validate` asociadas en fuentes y espejos; no hay nueva autoridad de contenedor.

Validación sobre el mismo artefacto: V3 ampliado 38, lecturas puntuales 15, reunión 24, edición y alta vacía 38: 115 casos PASS, cero omitidos. Se cubren valor/presencia/alias de lookup, target objeto, pruebas falsas o adicionales, borrado del original con hijo no aprobado y Graph previo coherente, escrituras SIDE, recibo negativo con negocio, recibos previos positivos o negativos retenidos sin reescribirlos, replay y claims de emisor/proyector que no crean recibo positivo ni escriben negocio. Son pruebas de SDK y Rules en emulador; los casos de claims no sustituyen los ensayos del Guard real de Root.

El control fortalecido de recibos retenidos pasó después de la actualización de Desktop: 38/38, 25029.2949 ms, Java cerrado. La corrida anterior quedó parcial durante la actualización; se conserva separada y no se acredita. También se conserva el primer intento con dos timeouts y cero subcasos. No se ampliaron tiempos ni se modificaron aserciones para el recheck.

Falta incorporar las hojas cerradas de materiales, simulador y archivo, medir el tamaño final, acreditar sus nuevas operaciones y volver a probar la composición RAW de Root. Esto no acredita todo Compras ni una activación remota. No hubo cambios en Hosting, Firebase remoto, ventanas o registros reales.
