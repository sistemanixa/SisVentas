# Bajas por HTTP en laboratorio V4

## Integración

Contrato de controlador-bajas-local.md, cinco acciones sin rutas adicionales. Cargar explícitamente admin-delete-lab-transport.js y pasar a Controller.create el send de SVAdminDeleteLabTransportV4.create({port,authorization}), junto a current, storage, databaseId y uid de la sesión. authorization devuelve en cada llamada la autorización ficticia del anfitrión. Sólo loopback, sin cookies ni redirecciones. El ensayo es Node a Node. Sin CORS ni registro en la aplicación.

En servidor usar laboratory({mode:'demo-v4-delete-lab',host,databaseId,secret,authenticate}) de cotizador/admin-delete-emulator-v4.js. host es loopback con puerto exclusivo de RTDB, databaseId un UUID aleatorio por ensayo, secret un Buffer aleatorio de 32 bytes por base, authenticate resuelve sincrónicamente la sesión ficticia. Conservar esos parámetros en el anfitrión durante el ensayo. initialize({kind:'v4-fictional',originals},grant) sólo admite una base nueva. handler(lab) de admin-delete-http-v4.js se entrega sin montar. Vincular exclusivamente a 127.0.0.1 en puerto privado distinto al del emulador. No exponer inspect, insert, revoke ni initialize por HTTP.

El permiso y su revisión se cotejan con el administrador del corte. Una revocación debe pasar por revoke para competir atómicamente. La confirmación recalcula el plan completo, lee el respaldo firmado y publica alcance, originales resultantes, proyecciones, bloqueos y comprobante en una escritura condicional. Ante conflicto vuelve a consultar hasta cinco intentos. Ante acuse incierto consultar resolve con el ticket persistido. backup vuelve a verificar el respaldo sin devolver registros. Una cancelación concurrente puede dejar un respaldo sin comprobante. Ese respaldo por sí solo no acredita una baja.

## Seguridad

Sólo Seguridad ejecuta la variante oficial, en emulador descartable exclusivo ya configurado para las lecturas y escrituras ficticias del ensayo, sin datos reales. Definir FIREBASE_DATABASE_EMULATOR_HOST con 127.0.0.1 y puerto dedicado distinto de 8080 y 9046, y SV_V4_DELETE_EXCLUSIVE con demo-v4-delete-lab. Ejecutar node --test test/v4-admin-delete-wire.integration.cjs. No inicia Java, no instala reglas ni utiliza credenciales. Diecinueve casos sobre namespace demo-v4-delete-lab y subárbol sv_v4_delete_lab con UUID nuevo por caso. Si el emulador deniega las operaciones detener la validación sin modificar permisos. El ensayo deja los cortes ficticios hasta descartar el laboratorio.

La prueba habitual node --test test/v4-admin-delete-wire.test.cjs usa HTTP real con doble local del protocolo ETag. Incluye tres conflictos intercalados antes de comparar la versión y una alteración del respaldo. No acredita Firebase ni sus reglas.

## Límites

El estado firmado se serializa en un solo valor para conservar claves con barras y mapas vacíos. Límite propio de 900000 bytes por escritura. El respaldo se crea por condición de ausencia en vault y se verifica por lectura y HMAC. Comparar la versión de state no condiciona simultáneamente vault. Requiere almacenamiento de respaldo inmutable con custodia independiente antes de uso real. No protege contra borrado o reposición de versiones firmadas por un operador del almacén. Sin restauración remota.

El escritor de prueba admite únicamente nuevas ventas con cliente canónico y pagos por clave de venta, en centavos positivos. Bloquea ventas dadas de baja y domicilios alcanzados, incluso un principal conservado sin domicilio. No acepta altas por alias. En el esquema real los múltiples escritores, altas de sedes, OT y vínculos históricos no participan de este corte. Una condición sobre un único nodo de RTDB no cubre esas otras rutas. Quedan pendientes autoridad real, custodia, aislamiento, cobertura de todos los escritores, escalabilidad y validación oficial. No habilitar.

## Ensayo restaurable y F8

El arnés ejecuta el mismo conjunto para cada almacenamiento. Comprueba los rechazos del servidor por rol administrativo, técnico y distribuidora, sesión delegada, modo de consulta, cambio de identidad o revisión y permisos parciales de administrador. Sólo se comprueba la autoridad del servicio sintético. RTDB recibe solicitudes sin credenciales, por lo cual este ensayo no verifica reglas por usuario de Firebase.

El método interno rehearse(token,ack) valida el comprobante, vuelve a leer el respaldo con los bloqueos previos y materializa una copia firmada bajo rehearsal con UUID distinto. Relee, reconstruye las proyecciones y reproduce el plan exclusivamente en memoria para cotejar los hashes finales del comprobante. Los ensayos comparan originales y proyecciones completos con la captura previa y comprueban que el estado vigente permanezca intacto. Usar bases nuevas. Los respaldos anteriores sin bloqueos carecen de evidencia suficiente para este ensayo.

En F8 la venta ficticia tiene pago propio, otra venta con pago y reserva independientes y una OT con dos entregas. Se verifica archivo sin reintegro o reversión explícita con reintegro neto, rechazo de comprobante distinto y recuperación del pago y OT en la copia. No se ejecuta la interfaz F8 ni se habilita restauración operativa.
