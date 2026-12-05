# Reglas V3 sobre la base publicada v3.23.7

Copia aislada desde `dd5022b4a6eccd9b634ef74b8a7936fd5682926c`, rama `codex/compras-v3-rules-integracion-20261205`. No modifica frontend, index, Service Worker, Guard, Store, Runtime, Wire ni el checkout del coordinador. No despliega ni escribe datos reales. El slot pesado queda reservado al ensayo de Runtime RAW259 del coordinador; este bloque sólo usa lectura y Node.

## Composición privada entregada

Archivo local `tmp/compras-v3-reglas-integradas-20261205/final-rules.private.json`,9539584bytes, SHA256`1a1f10304f1d9a27e83ba8c59c83698867ea3b4bdf9fac6d54b10721a454c327`. Manifest privado al lado, con hashes de todos los módulos. No versionar ni desplegar automáticamente.

Fórmula: `ServiceRoot.build(V3.build(base8c0b))`. La base exacta tiene SHA256`8c0b6b99c37e2cabec8f167b633c14c39b347a586234ff2049c9a9f1b1dc5276`. V3 ya aplica pausa legacy OLD+NEW antes de grants aprobados y OLD al final. El overlay del coordinador sólo agrega metadata y restringe claims de otros carriles; no se duplica innecesariamente la pausa final. Se comprobaron estáticamente289 nodos `.write` de fuentes y resúmenes con la condición OLD. No sustituye la prueba real de permisos o concurrencia.

El cliente generado es byteidéntico al freeze17b084/11d956:9322039bytes, SHA256`9809fe379cccf65aa40d2d8bd2ac0b22aad6cbf43985d43517ab513345ad0134`. Las pruebas nativas25/25 y13/13 pertenecen a esos freezes; no se repitieron en esta copia mientras el coordinador usa el emulador. Aquí sólo se ejecutaron3 pruebas Node de pausa, composición determinista, sintaxis y diff.

**Corrección posterior de índice, solicitada tras HTTP400 real del emulador Root:** se agrega exclusivamente `listaMaterialesId` a `.indexOn` de `sisventas/ordenes`, preservando los diez índices previos. Nueva copia privada `final-rules-order-index.private.json` al lado de la anterior,9539604bytes, SHA256`407e25bba407bb93396181d3ecd064ec462ed84e1914a33065bb8de997856c88`. El diff JSON respecto del archivo1a1f contiene exactamente `rules/sisventas/ordenes/.indexOn/10`; no cambia `.read`, `.write` ni `.validate`. Manifest nuevo separado. El archivo1a1f permanece para conservar el intento que no podía ejecutar la consulta.

Inventario estático del query del circuito actual: Request.receipt completa, cancel-input y close-plan consultan órdenes por `listaMaterialesId` (nuevo índice); prepare-sale consulta listas por `ventaFbKey` y `ventaId` (ambos índices ya presentes). Los otros módulos revisados usan lecturas puntuales, y el emisor revalida las mismas consultas con `queryFresh` antes de commit. No se añade un índice de proveedores por nombre ni un fallback de lectura total.

## Clausura mínima de builders

Se portan sólo estos seis archivos desde los freezes, sin sus árboles completos:

- `scripts/lib/purchase-approved-direct-v3-rules.cjs`.
- `scripts/lib/purchase-approved-v3-proof-rules.cjs`.
- `scripts/lib/purchase-commercial-source-pause-rules.cjs`.
- `scripts/lib/purchase-approved-direct-rules.cjs` como dependencia de construcción, no como un carril V2 listo para activar.
- `scripts/lib/purchase-stock-create-direct-rules.cjs`.
- `scripts/lib/purchase-list-edit-direct-rules.cjs`.

Dependencias ya presentes en main y conservadas: `scripts/lib/sdk-admission-pause-rules.cjs`, `cotizador/labor-fence-policy.js`, `js/core/operational-read-model.js`. El overlay `scripts/lib/purchase-approved-service-rules.cjs` pertenece al coordinador; el usado para la composición tiene SHA256`6d93887c33eeb69132f26457f31736fc14f05071ce63ce2d30d43c9b2ca3396e`.

## Revisión estática del contrato de servicios

El gate de emisión acepta aprobación schema2 sólo con `sv_purchase_protocol/config/approvalSchema=2`; los resultados terminales rejected/resolved schema1 se distinguen de la aprobación comercial. Conserva solicitud propia, rol, revisión, versión de acceso, expiración y fence.

El gate de proyección no examina la versión de la intención y por tanto no veta schema3. Exige claim reservado, fence/modo servidor, receipt committed y actor ligado a aprobación, pending/active exactos, y restauración conjunta de las tres vigencias. La validación tipada de la intención ocurre en `purchase-commercial-event-contract.validateIntent`, que acepta schemas2/3, y la proyección acepta aprobaciones1/2 con hasta64 registros para schema2. **Esto es lectura de código, no acreditación nativa de emisor→SDK→proyección.**

## Entrada de volumen para el BusinessPlanner completo

`test/helpers/purchase-approved-v3-business-volume-input.cjs` deriva del generador de61 productos anterior, agrega únicamente un maestro de proveedor ficticio y construye request receipt con expectedHash del original,61 líneas escalares y sin expectedItem del cliente. Ofrece lecturas puntuales y una única consulta acotada de órdenes por lista. No modifica módulos del coordinador ni la aceptación anterior Receipt→Materializer.

La primera comprobación Node con el BusinessPlanner del coordinador ya devuelve64 registros tras su arreglo de maxTargets, pero detectó123 precondiciones con sólo3 rutas distintas: activo/nombre del mismo proveedor repetidos61 veces y cobertura Graph una vez. `Materializer.Manifest.conditions` rechaza esos duplicados con `SV_PURCHASE_MANIFEST`; se informó al propietario para que coaleszca sólo duplicados idénticos y rechace contradicciones. No se deduplicó en el arnés ni se ocultó el fallo. La prueba anterior de volumen no pasaba por BusinessPlanner y conserva su alcance original. No hay un nuevo positivo completo de este ensamblado todavía.

Después del arreglo del coordinador, `test/purchase-v3-business-volume.test.cjs` pasó **4/4 en Node**, cero skip: BusinessPlanner→Request real→Materializer→Contract→Wire produce64 registros/2780targets/918precondiciones, patch259348bytes. Preserva datos y request originales, coalesce las precondiciones a3 rutas, incorpora `recibidaEn` de lista y rechaza schema1/límites previos incluso si el cliente pide4096. No modifica módulos o claims del coordinador. Es una prueba de generación, **no un commit SDK ni emisor/proyección nativos**.

El test configura `SV_PURCHASE_V3_SOURCE_ROOT`. Opcionalmente `SV_PURCHASE_V3_RAW_ROOT` selecciona exclusivamente módulos de una clausura RAW plana y su copia servidor de Wire; un resolver acotado bloquea imports fuera de esa raíz salvo paquetes node_modules. No existe fallback a Git. La modalidad RAW opcional está preparada pero no ejecutada en este bloque: no se certifica extracción completa ni paridad de una imagen. Root conserva el slot del emulador para su prueba real.

El coordinador informó posteriormente positivo real2/2 con100 módulos RAW: solicitudSDK→BusinessPlanner receipt→emisor Guard/Store→aprobación2→Wire/intención3→SDKcuatro dominios→proyección Guard/Store, usando el final con índice407e25. Revocación posterior al commit aún permite terminar índices; replay y proveedor obsoleto se rechazan. Es evidencia reportada por Root para el caso pequeño; no se reejecutó ni se atribuye a esta prueba Node de volumen, ni certifica UX/GCP.
