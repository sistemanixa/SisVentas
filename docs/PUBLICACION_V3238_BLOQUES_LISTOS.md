# Corte v3.23.8: bloques terminados

**Cierre externo verificado:** fuente funcional `3a089c4e9322204f15fdb1cf10ea6d6297932fbe`, Hosting `sites/nixa-sisventas-seguro/versions/047ab9f54adcd301`, 770 activos. Contrato RAW `276ffe7ad7ecacfcc5b2c25837500190a46e82abcba72f93a8e64f367cb79acb`; HTTPS **771/771 PASS**, bytes y cabeceras, incluidos raíz e índice. El script oficial sincronizó aviso Firebase `v3.23.8-firebase` después de verificar la web. Backend260/Rules8c0b como se detalla abajo. Compras candidato excluido. El estado «pendiente» de las secciones de preparación es evidencia histórica, no el estado externo final.

## Alcance y estado

El titular autorizó por el chat de Gastos personales publicar los bloques terminados y luego continuar Compras. Este corte **excluye Compras directo a Firebase en desarrollo** y sus Rules V3, separación, recuperación, emisores y proyecciones candidatos.

Frontend preparado desde `dd5022b4`, incorporando la composición `56263cb4`: Gastos personales `5c1f9956`, selector de moneda `c257da4e`, Cuenta corriente `c81ff402`, carga inicial de Catálogo `93b714de`, estilo único `3377a0ae`. Se portaron únicamente los cambios funcionales de Cobranzas/listados `eaa0da33` al nuevo monolito inmutable y la limpieza de notas `281a15cd`. Esta última retira 228 entradas anteriores a v3; conserva 449 entradas, incluida v3.0.0 y la nueva v3.23.8. No borra archivos históricos ni publicaciones.

La aplicación, índice, versión inmutable, version.js, caché y referencias de activos están alineados en v3.23.8. Se conservan los monolitos anteriores. Las copias locales 8765/8766 y sus colas no se usaron como fuente ni se recargaron.

Al preparar este documento: Hosting todavía sirve v3.23.7. El servidor de Cobranzas ya está en `cotizador-cobranzas-saldo-total-260` al 100%, con la única hoja descrita abajo; Rules remotas siguen `8c0b6b99…`. Publicación y aviso web pendientes del procedimiento seguro.

## Verificación

- Puerta oficial Node22, cinco lotes seriales: **12.990 casos, 12.834 PASS, 11 FAIL, 145 SKIP**, sin cancelaciones. El registro original se conserva; no se presenta como puerta sin fallos.
- Los once fallos se aislaron en arneses: cinco esperaban tarjetas de Admin desde Administrativo; tres extraían funciones sin el nuevo Map de progreso; uno leía el número de venta antes del inicializador diferido existente; dos no cargaban los ayudantes reales de selección de texto. Se conservaron los oráculos de deuda, alcance, saldo, recibos, una escritura y plazos.
- Recheck de los seis archivos afectados: **58/58 PASS**. Positivo Admin verifica deuda de $9.700 y filtro +30; Administrativo mantiene la tabla/extracto con tarjetas ocultas y marcador HTML inicial intacto.
- Focal compuesto previo: **145/145 PASS**. Roles/menú: **3/3 PASS**; prueba histórica de Catálogo separada: **1/1 PASS**; Novedades/bienvenida: **2/2 PASS**.
- El ensayo histórico de Catálogo produjo una captura de login, por lo que no se acreditó como prueba visual del primer ingreso. El ensayo posterior de aplicación completa, con `_completarLogin` y security-storage reales y datos ficticios, pasó **3/3**: Admin1280 y Administrativo390 con producto visible, una lectura de productos por perfil y cero errores; Administrativo sin permiso vuelve a Dashboard sin leer productos. Sin forzar readiness ni esconder login.
- Se inspeccionaron capturas ficticias de Cuenta corriente y menú a390/1280 y las tres capturas de ingreso real a Catálogo. El ensayo de menú acredita recarga limpia entre versiones y coherencia de URLs; no se presenta como prueba integral del ciclo de actualización del Service Worker.
- `ValidarLocal`, sintaxis y `git diff --check` pasan. Las evidencias y capturas privadas permanecen fuera de Git.

## Servidor: sólo Cobranzas

Se leyó nuevamente servicio, revisión, imagen y Rules efectivos. La base259 recibía100% y usaba imagen `sha256:785a57172f49817cacfc4036ad7f5d3e0bde1ad85f1f724a422c0d4a24affacc`. La hoja efectiva payment-commands se extrajo por digest, respetando orden de capas y whiteouts; su SHA256 era `515c84c37348d1d4011512fe0fe8a940f322895ceeb2518c16d3477756657c17`.

La candidata `e8566eb26bed15fed300d22559c179f70e58db6d98ec2b27223f7192b4a7abd9` contiene sólo dos hunks: comparación exacta del saldo fresco cuando se pidió Saldo total y respuesta con esa marca y ajuste. No se desplegó la hoja Git completa, cuyo resto difiere del servidor.

Ensayo RAW: **2/2 PASS, 0 SKIP**, 79 dependencias de la clausura efectiva y Rules remotas exactas `8c0b6b99c37e2cabec8f167b633c14c39b347a586234ff2049c9a9f1b1dc5276`. Saldo desactualizado rechaza sin pago; saldo exacto/reintento conserva USD, cotización, ajuste y datos privados, con una sola escritura. La primera corrida falló por el adaptador del arnés que devolvía una Promise en Snapshot.val(); se corrigió para esperar el GET y devolver un valor síncrono, sin cambiar código comercial ni Rules. Se conserva el rojo original.

Imagen260 `sha256:861ba67ccf084de541002dcf98ae4986c0ee4790938da89b0af060e18a06d92a`: las152 capas originales son un prefijo idéntico; la153 sólo contiene `app/payment-commands.js`. Configuración ajena intacta. Registro por digest, sin tag mutable de imagen. Revisión inicial0% verificada lista: spec/entorno/referencias de secretos y tags conservados; única anotación distinta, operation-id. Luego se movió100% a260 y se releyó tráfico y conservación de todos los tags anteriores.

No se registraron cobros reales para probar, ni se alteraron Rules, IAM, DNS o datos financieros. Las siguientes composiciones de Compras deben preservar esta hoja260, aunque sus pruebas anteriores usen RAW259 para rutas que no cambiaron.

## Salida

Desde checkout limpio y SHA revisado: commit/push del alcance, `deploy-secure-hosting.cjs --apply --expected-commit SHA`, verificación HTTPS de activos y cabeceras, y sólo después `actualizar-nodo-version.ps1 -Version v3.23.8`. Registrar cierre externo real en CONTEXTO_ACTUAL; un push no acredita Hosting.
