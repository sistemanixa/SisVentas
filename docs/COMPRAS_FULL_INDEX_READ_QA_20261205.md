# Prueba preparada de lectura de Compras en índice completo

Estado: **preparada, NO ejecutada**. Fuente prevista: candidata `8e2c8d3869795c4a2b111f6bbd5148c819f4601c` o freeze posterior revisado. No acredita un resultado de navegador.

Archivo portable: `test/purchase-full-index-read-lifecycle.native.cjs`. Sólo agrega prueba; no modifica helpers compartidos, aplicación, modelos, infraestructura ni datos reales.

## Prerrequisitos para el coordinador

- Poseer previamente el mutex exclusivo `C:/SisVentas/tmp/sisventas-heavy-qa.lock`. La variable siguiente declara esa posesión; **no adquiere ni reemplaza el mutex**. No lanzar mientras PDF u otra prueba pesada lo posea.
- Fuente única congelada con índice/activos y `52c0d54f` integrados. `SV_PURCHASE_FULL_INDEX_SOURCE_ROOT` apunta a esa raíz; no a `cotizador/` ni al espejo 8765/8766.
- Node22 y Playwright disponibles mediante `NODE_PATH=C:/SisVentas/cotizador/node_modules`; Chrome instalado o `CHROME_BIN` explícito. Ejecutar con cwd en la raíz de esa fuente, porque los helpers existentes tienen lecturas relativas.
- El fixture actual `client-account-full-app-fixture.cjs` y su dependencia `client-account-volume-fixture.cjs` deben conservar su API `start({route}) → state/server/url/close`. Generan datos sintéticos; no necesitan Java, credenciales o RTDB remoto.
- SDK de transporte sustituido por el fixture existente. La prueba conserva todos los scripts locales del índice y su orden, y ejecuta la línea real `SVPurchaseCommercial.install` del módulo Firebase sobre ese transporte. El login es el callback exacto del fixture existente, reutilizado también al reingresar. No se sustituye `SVDataReadiness`, no se llama a `ready()` desde el test ni se redefine su estado.

Después de adquirir el mutex, en un único proceso:

```powershell
$env:NODE_PATH='C:/SisVentas/cotizador/node_modules'
$env:SV_PURCHASE_FULL_INDEX_READ_QA='1'
$env:SV_PURCHASE_HEAVY_QA_LOCK_HELD='1'
$env:SV_PURCHASE_FULL_INDEX_SOURCE_ROOT='C:/SisVentas/.local/compras-costos-firebase-20261204'
& C:/SisVentas/tmp/node22-portable-20261104/node.exe --test test/purchase-full-index-read-lifecycle.native.cjs
```

No ejecutar esta instrucción durante la preparación. Sin opt-in, los dos casos quedan omitidos y **no cuentan como validación**. El archivo sólo se comprobó con `node --check`.

## Oráculos y límites

390/1280: índice completo → Dashboard → Órdenes → Balance → Órdenes; fuentes reales completan la barrera de lectura. Los resúmenes se construyen con `OperationalReadModel.plan` y el digest canónico de los originales sintéticos, siguiendo el seed del runtime nativo. No hay flags de readiness forzados para ocultar un fallo.

Exige exactamente cuatro escuchas únicas de Compras: indicador global y tres índices operativos. En 400 ms de reposo no debe haber nuevas lecturas ni suscripciones **de esas fuentes**; no equivale a medir toda la red del sistema o latencia productiva. Durante Órdenes/Balance no se admiten lecturas de colecciones RAW de Compras ni fallback al padre `sisventas`. El Dashboard tiene controles de raíz propios en el fixture existente; no se atribuyen a Compras ni se ocultan sus errores.

Cambios de epoch/revisión/DB reabren fuentes nuevas autorizadas. Rol sin acceso retira todo; al volver a admin se reanuda. Logout usa `_bloquearInterfazSinSesion` real y el reingreso reutiliza el login ficticio. Callbacks retirados se reproducen deliberadamente sin el filtro del SDK para comprobar que el consumidor no inspecciona snapshots, modifica estado o repinta DOM. Cada retiro debe ejecutar una sola cancelación.

Se exige cero intentos de escritura en el transporte y originales sintéticos intactos. Si aparece un intento legítimo de presencia durante el arranque del fixture, **conservar el rojo y clasificarlo**; no eliminar la aserción ni afirmar cero escrituras totales. Ninguna pantalla usa 8765/8766.

No demuestra autenticación Google, permisos de Rules, commit de negocio, emulador, worker RAW260 ni formularios de Compras. El fixture de cuentas prepara un volumen sintético considerable; por eso su ejecución sigue reservada al turno pesado integrado, aunque no cree Java.
