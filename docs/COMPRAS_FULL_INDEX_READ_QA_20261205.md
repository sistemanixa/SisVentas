# Lectura de Compras en índice completo: validación ficticia

Estado al 05/12/2026: **2/2 PASS, 0 FAIL, 0 SKIP, 0 cancelaciones**, anchos 390 y 1280. Corrida final `153040`, duración total **11,9449458 s**, fuente `a368aec2c4e29cc3ae13c509b976af792a727230`. Acredita el ciclo de lectura con login y transporte SDK ficticios; no habilita Compras para datos reales ni publicación.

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

Ejecutar únicamente en un turno autorizado con mutex. Sin opt-in, los dos casos quedan omitidos y **no cuentan como validación**. La corrida final usó el wrapper privado `tmp/run-purchase-full-index-read-20261205.ps1`, con adquisición real `FileShare.None`, salida 75 si estaba ocupado, liberación en `finally` y comparación de siete hashes antes/después. Terminó con salida 0; Chrome, servidores ficticios y mutex quedaron cerrados/liberados. No se usaron las ventanas 8765/8766.

## Oráculos y límites

390/1280: índice completo → Dashboard → Órdenes → Balance → Órdenes; fuentes reales completan la barrera de lectura. Los resúmenes se construyen con `OperationalReadModel.plan` y el digest canónico de los originales sintéticos, siguiendo el seed del runtime nativo. No hay flags de readiness forzados para ocultar un fallo.

Exige exactamente cuatro escuchas únicas de Compras: indicador global y tres índices operativos. En 400 ms de reposo no debe haber nuevas lecturas ni suscripciones **de esas fuentes**; no equivale a medir toda la red del sistema o latencia productiva. Durante Órdenes/Balance no se admiten lecturas de colecciones RAW de Compras ni fallback al padre `sisventas`. El Dashboard tiene controles de raíz propios en el fixture existente; no se atribuyen a Compras ni se ocultan sus errores.

Cambios de epoch/revisión/DB reabren fuentes nuevas autorizadas. Rol sin acceso retira todo; al volver a admin se reanuda. Logout usa `_bloquearInterfazSinSesion` real y el reingreso reutiliza el login ficticio. Cada ancho verificó cuatro fuentes únicas por contexto y 24 suscripciones acumuladas, con una sola cancelación por fuente retirada.

El oráculo causal reproduce callbacks retirados **sin ceder el turno**: drena registros previos de `MutationObserver`, exige cero inspecciones de snapshots, cero mutaciones en todo el documento, estado idéntico y cero escrituras atribuibles al replay. Instrumenta y restaura temporizadores, rAF, idle, `queueMicrotask`, `Promise.then/catch/finally` y retornos async: cualquier trabajo programado por el callback falla, aunque su mutación ocurriera después. Las seis fases por ancho cumplieron todos esos ceros. Es un oráculo de las vías usadas por los callbacks actuales, no un hook universal de toda programación intrínseca de JavaScript.

La preparación visual visible usa APIs canónicas y marcadores reales, con doble llamada idempotente; las superficies ocultas difieren su preparación sin forzar visibilidad ni readiness. El HTML entre turnos y el control sin replay se conservan como **diagnóstico**, no como atribución causal: los scans responsive ya encolados pueden cambiarlo sin callback retirado. No se filtran clases ni se ignoran mutaciones causadas por el replay. El estado asíncrono, los retiros exactos y los oráculos de negocio siguen siendo aserciones.

Cada ancho alcanzó **cero escrituras de Compras/financieras**, cero escrituras HTTP al servidor ficticio y RAW `sisventas` idéntico. Se contaron separadamente **8 intentos de presencia bloqueados: 4 set y 4 remove** por ancho. Sólo se clasifican referencias exactas previamente registradas del UID ficticio `u`, protocolo `cx2`, métodos/campos/roles/timestamps cerrados; cualquier llamada desconocida falla. **Todo el transporte sigue bloqueando escrituras**, incluida presencia; no se afirma cero intentos SDK globales. Los dos helpers de oráculo tienen **34/34 pruebas Node PASS**: 18 causales y 16 de clasificación de presencia, con negativos de mutación, programación diferida y rutas/campos ajenos.

## Evidencia final y corridas anteriores

Log privado final: `tmp/purchase-full-index-read-20261205-153040.private.log`. Los artefactos privados no se agregan a Git. Se conservan separadamente los rojos, sin sumarlos al resultado final:

- `150424`: 0 PASS / 2 FAIL; comparación HTML asíncrona afectada por preparación responsive diferida.
- `151218`: 0 PASS / 2 FAIL; el ciclo y los controles llegaron al contador global de intentos, que incluía presencia ficticia bloqueada. El assert RAW posterior aún no se había alcanzado.
- `151946`: 1 PASS / 1 FAIL; móvil completó negocio/RAW y escritorio detectó layout que cambiaba **sin replay** en el control. Esto motivó la atribución causal aprobada, no un filtro de clases.

Siete hashes SHA256 iguales antes y después de la corrida `153040`:

| Archivo | SHA256 |
| --- | --- |
| `index.html` | `5598a4199330624c598ed3cf7f800bb3eafb795fc65bb4cc6f22d29daf6081e6` |
| `js/core/firebase.js` | `a62cb704448bb18c31995da86e3eb61cf4e7928e475273f39dcf7158991970bd` |
| `js/core/purchase-commercial.js` | `0c22aa689bed7ae55ff9d439865207fbb41dcf1610b25b86df113177e9a85d2c` |
| `js/modules/purchase-orders.js` | `ab2660ea1be1a0cd3aa7eabd7dae1cf95446947ac708502008eefe29b630f7f3` |
| `js/core/data-readiness.js` | `51b2329a8a4c4e9e53a78337b6c6525ca0fcd91d29ac755a62edd27d380e8019` |
| `test/purchase-full-index-read-lifecycle.native.cjs` | `c8b875037e35b33784756c02375ce806e77ed41a5d952c6be8bfad2f32d0083f` |
| `test/helpers/client-account-full-app-fixture.cjs` | `96db794c936b9c2357fe393fb8a901bcbf7520da89bc5e01516d9603b80faf1e` |

No demuestra autenticación Google, permisos de Rules, commit de negocio, emulador, worker RAW260 ni formularios de Compras. El fixture de cuentas prepara un volumen sintético considerable; por eso su ejecución sigue reservada al turno pesado integrado, aunque no cree Java.
