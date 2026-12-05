# Volumen V3: candidata local, sin activar

Ensayo aislado sobre el builder validado17b084cd. No modifica Rules, Contract, Wire, modelos o hooks del coordinador. No ejecuta el emisor/proyector RAW259, GoogleOIDC, UI ni datos reales. Hostingv3.23.7/main`dd5022b4a6eccd9b634ef74b8a7936fd5682926c` y backend259/Rules8c0b se preservan según el estado compartido; no se hizo un GET remoto nuevo.

## Construcción y resultado

`test/helpers/purchase-approved-v3-volume-fixture.cjs` importa desde la copia candidata del coordinador Receipt, Materializer, Contract y Wire reales, con Graph/Pages/Accounts y resúmenes operacionales genuinos ficticios. Construye una recepción de61 productos con venta, orden, lista y61 inventarios: **64 originales**, exactamente la cota máxima. Resultado:2779 targets y915 precondiciones, ambos superiores a512.

`test/purchase-approved-direct-v3-volume.native.cjs` genera la fixture en memoria y envía el patch de Wire por el SDK real al emulador. Sólo renueva createdAt/expiresAt de la aprobación al sembrar; no reescribe targets, recibo, intención ni timestamp del servidor. Se verifica cada target aplicado,64/2779/915 proofs, costo total de venta1464, total comercial intacto e inventarios con general1/reservado2/enCompra0. Graph conserva sus imágenes anteriores; el ensayo termina pendiente de proyección y no acredita que los índices estén actualizados.

**13/13PASS,0FAIL,0skip,exit0.** Un positivo completo; replay denegado con estado conservado; rechazo de subset de hojas, targetproof513 ausente, preconditionproof513 ausente, recordproof32 ausente, último recordproof63 ausente, proofs extra4095 inexistentes, recordproof64 fuera de cota, stock ajeno y cambio de precio público. Cada negativo conserva todos los originales/resúmenes y no crea recibo, pending ni marcador comercial. El materializador real rechaza una recepción de62 productos/65 originales antes de producir Wire.

No se cambia el timeout180000ms del arnés ni se retiran aserciones. Se verifican los SHA256 de siete módulos del coordinador antes/después para detectar cambios durante la corrida. No se instaló ningún módulo ni se alteró esa copia. La prueba usa sólo un proceso Java propio, cerrado y colectado al terminar; sin Chrome ni cambios en8765/8766.

## Medición de esta corrida

| Concepto | Resultado |
|---|---:|
| Productos/originales |61/64|
| Targets/precondiciones |2779/915|
| Aprobación JSON |665677bytes|
| Fuentes privadas JSON |32115bytes|
| Patch SDK JSON |259253bytes|
| Intención JSON |21888bytes|
| Rules JSON |9322039bytes|
| Generación de fixture |622.2294ms|
| Inicio del emulador/carga de Rules |10002.107ms|
| Update SDK positivo hasta ACK |13331.0628ms|
| Ensayo con cleanup Java incluido |155658.315ms|
| Duración completa informada por Node test |155777.131ms|

Los diez rechazos adversarios medidos desde update hasta rechazo tardaron entre11225.7111 y13674.9928ms. La duración total incluye esos intentos, verificaciones y reseeding, además del positivo. Son mediciones locales de esta PC/emulador, no una predicción de latencia remota o Android. No se usó el wrapper UI con su propio timeout; sólo el SDK y el patch real de Wire.

Log íntegro privado: `tmp/compras-v3-volume64-native.private.log`. Métricas y hashes detallados: archivo `metrics.private.json` de la carpeta temporal `sv-purchase-v3-volume-gfl2qq`, no versionados. La fixture de volumen no se exporta a producción ni se guarda en el repositorio; el generador contiene únicamente datos ficticios.

## Reproducción y límites

Con Node22 y dependencias locales disponibles, indicar `SV_PURCHASE_RULES_BASE` al snapshot8c0b y `SV_PURCHASE_V3_SOURCE_ROOT` a la copia del coordinador `compras-costos-firebase-20261204`, y ejecutar `node --test test/purchase-approved-direct-v3-volume.native.cjs`. Coordinar antes el único slot Java; el test no usa los puertos de revisión8765/8766. Los requisitos ausentes producen skip explícito, que no acredita la prueba; esta corrida tuvo cero skip.

Se acredita el máximo de64 originales y un lote mayor que los antiguos límites21/512. **No se acredita un positivo con4096 targets o4096 precondiciones exactas**: se probaron2779/915 y el rechazo de proofs extra4095 para ese lote. No cambiar la aprobación para aparentar ese extremo. Restan integración del emisor/proyector efectivo, recuperación y DTO/UX completos, así como la puerta del paquete integrado antes de una activación coordinada. No declarar todo Compras directo ni habilitado por este resultado.
