# Decisión de habilitación

22f joint.patch SHA-256 binario 72F6C2E521AE855F0C8E331DE02341B0D153916D0030174A097856BBBC3F2829, manifiesto 22/22 cotejado. Cliente V3 aislado sobre f6d65558 con parche 210F5ACD83E7718A5D5684502C6722C4F917A9AC65DA76E04FE3965EA334CAE1 y V4 85eea3b3. Estricto significa sv_labor_config/otDeliveryStockVersion numérico 1, compatible significa campo ausente. No confundir con variantes de Compras.

## 24 controles en RAM

Dos contextos independientes del mismo admin ficticio, OT distintas sobre una venta y el mismo SKU. La segunda pestaña ya consultó disponibilidad y armó el POST. Antes de procesarlo se ejecuta el de la primera. Cada fila se verificó con una unidad libre y con una asignada. Pestaña anterior f6d65558 frente a V4 actual, o be61d27c frente a V3 parcheada. Ambas anteriores omiten stockProof. También se probó V4 8d150e4f, anterior al ticket pero con prueba, frente a V3 parcheada.

| Pestaña que confirma primero | Segunda ya preparada | 22f compatible | 22f estricto |
|---|---|---|---|
| Actualizada | Anterior sin prueba | Dos remitos, ajuste +1 indebido | Primera confirmada, segunda 409 |
| Anterior sin prueba | Actualizada | Primera confirmada, segunda 409 | Primera 409, segunda confirmada |
| Actualizada | Anterior con prueba | Primera confirmada, segunda 409 | Igual |
| Anterior con prueba | Actualizada | Primera confirmada, segunda 409 | Igual |

20 conflictos SV_OT_DELIVERY_CONFLICT con svLaborAttempted false. Con una entrega, saldo general 0, revisión 2 y cero ajustes. Con dos, saldo 0, revisión 3, ajuste único por 1. Asignación ajena, venta, pagos y comisiones conservados. Sin reenvío ni consulta pendiente. El verde verifica también la reproducción del resultado inseguro.

Límite de datos. La OT other incluye entregada y devuelta iniciales explícitas. Sin asignación previa puede fallar SV_OT_MATERIAL_REVIEW por ot-material-state.js 36. En una exploración inicial falló por eso como primera entrega efectiva tras el veto de otra, sin probar la carrera buscada. En la matriz se usó ot para la primera entrega efectiva y other para la competidora, invirtiendo claves cuando la antigua iba a recibir el veto inicial. No generalizar a OT de origen incierto.

## Barrera

No habilitar en modo compatible si pueden quedar clientes sin prueba. Comprobar recursos de custodia y ciclo emparejados en HTML, SW, caché y pestañas efectivamente cargadas, guardar o resolver intentos pendientes y retirar versiones anteriores. Exigir evidencia de que todos los emisores de entrega imponen la prueba y revalidan configuración antes del compromiso (ot-delivery.js 82–93). El servidor no certifica que el selector se abrió después del GET. Una mezcla antigua que envíe una prueba tardía no queda cubierta por la bandera. Ante 409 exigir reapertura actualizada y nueva acción. No desactivar la barrera para aceptar pestañas viejas.

Reproducción desde V4 con test/ot-material-success-reconciliation.test.cjs. REPO apunta a Git local con los cuatro cortes, OT_PORT y OT_LEGACY_REF a return17/verify, PATCHED al directorio aislado ot-pair, CYCLE a cycle22f, PROFILE=22f. Ejecutar node --require ./check-v3.cjs ./last.cjs con rutas absolutas de los dos auxiliares. Selector controlado, sin navegadores, tráfico, activación ni prueba de despliegue.



## Huellas SHA-256 con finales LF

### f6d65558632a513d04a109a44eb9f2f0c5184cf2

- js/modules/ot-lifecycle.js b26f7b9216929aa97094a4457dc20f28d6ab297da4758cb7af5a7037baba0da3
- js/modules/ot-material-custody.js 4fd572e64cdba9233079b3ccf570f35e1e6ef7cfdd228de3482f23372e6eb332
- js/core/labor-write-recovery.js d3560f73f06d529d4d032c973ed1023d55f68ae531be01af5762b52628271cb5
- js/core/commercial-money.v1.js 0b4e003af1bf678c0be4f4e4770fdeb1b2c25cd62df0d68e0b0fce3f606c4fa5
- js/modules/ot-material-rows.v1.js 607b1e2b4f8aa9934840965fae66760b47ecc11b2415998bfc8993a7dc91ab1c

### be61d27cf4b3c3a641015f7c6278978475db9ea9

- js/modules/ot-lifecycle.js 015cd7911ba388bbb76dd128509c2a521547f59cc55621c19acdcb9e2ee851ed
- js/modules/ot-material-custody.js 56e9432a24daa48274b216480598e652a9ccae0dbd53685125e957b296f31174
- js/core/labor-write-recovery.js f9c3e1439a12b392b3f68b52981ae5885940d1075ecabda4a94479f46ef06eec
- js/core/commercial-money.v1.js 0b4e003af1bf678c0be4f4e4770fdeb1b2c25cd62df0d68e0b0fce3f606c4fa5
- js/core/ot-material-rows-model.js 607b1e2b4f8aa9934840965fae66760b47ecc11b2415998bfc8993a7dc91ab1c

### 8d150e4f4a88eef3857323519d5854ec2b112539

- js/modules/ot-lifecycle.js 05bd62086254653520fb13dda22877167dc01f65c6701c5c2855339ff0174b50
- js/modules/ot-material-custody.js 37ecc60c033facefaae1528719e7ba6b031fda0c07afb2df32f4605c9b5c331b
- js/core/labor-write-recovery.js a9c7fb13602fbd1b81bc274b160a0603e81394d7fbac324f5c51613dfc2525d6
- js/core/commercial-money.v1.js 0b4e003af1bf678c0be4f4e4770fdeb1b2c25cd62df0d68e0b0fce3f606c4fa5
- js/core/ot-material-rows-model.js 607b1e2b4f8aa9934840965fae66760b47ecc11b2415998bfc8993a7dc91ab1c

### 85eea3b3d511cd8b4b2ff3ba123ad34aef11efce

- js/modules/ot-lifecycle.js 126fadea262e7e8a402644b57421c78059d3b6234dd95da0246f4b25b2c6ea38
- js/modules/ot-material-custody.js ea4af2283bc8c0fba9678e3fffe766820dc8dad11a5065a36a0aee38411b86a5
- js/core/labor-write-recovery.js a9c7fb13602fbd1b81bc274b160a0603e81394d7fbac324f5c51613dfc2525d6
- js/core/commercial-money.v1.js 0b4e003af1bf678c0be4f4e4770fdeb1b2c25cd62df0d68e0b0fce3f606c4fa5
- js/core/ot-material-rows-model.js 607b1e2b4f8aa9934840965fae66760b47ecc11b2415998bfc8993a7dc91ab1c

### V3 aislada 210F5ACD

- js/modules/ot-lifecycle.js 4b4f1582841126021ddeb3c5f6a485afe503e1eabf246a2237b99a563e164b08
- js/modules/ot-material-custody.js c7c24f43ff3b28bba9329e2181fb91473b2f55d5b11601472aa8e9595c17b956
- js/core/labor-write-recovery.js d3560f73f06d529d4d032c973ed1023d55f68ae531be01af5762b52628271cb5
- js/core/commercial-money.v1.js 0b4e003af1bf678c0be4f4e4770fdeb1b2c25cd62df0d68e0b0fce3f606c4fa5
- js/modules/ot-material-rows.v1.js 607b1e2b4f8aa9934840965fae66760b47ecc11b2415998bfc8993a7dc91ab1c

### 22f

- ot-delivery.js 47fa54bde59a58090f72ba6c6537333d52eb037496b6c2a8b8e896b4ff1be2b1
- ot-custody-held-authority.js 6332a05fb3682e3f1d29f0f5f851bf90066552756d04ba8aef2026b0cfe86391
- ot-sale-create-command.js fdcbe30d38631b6262b1a5b05a42033e7cae552144b0a0da6eae5eb5ab5a6545
- ot-lifecycle-model.js 32fce0223685e3158ad59c51d06361a34bd6cc290ecc5ec43cbbb3930ff16cb9
- ot-lifecycle.js 5d4396f6e8409bd14ed5edf7f4185f5df583a182e594cff04125167ff3225ec8
- ot-stock-origin-v4.js 1a552df6ad0fa43e10c8fce754227a2c4bf8cb6620c693fbceed7ab922b438d2
