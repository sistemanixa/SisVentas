# Corte de regresión local V4 del 20 de diciembre

**Estado.** Candidata limitada para ensayo. Se congelaron las fuentes en `5c4219c07421ad13fa94eb7ea0931bb87dee7959`. El último cambio fue la regeneración del módulo canónico de Compras. Los documentos de cierre se versionan después del corte. No se intervino en producción ni se autorizó el relevo de V3.

## Identidad del corte

- Interfaz 4.0.0. La huella del manifiesto de origen es `dbdb7944e3a8792ed9aea627be7ffcfe47a07116a5cf27a47cb5f06652fee2ab`. Tiene 450 recursos, 407 URL iniciales y nueve diferidas. La capa de Coordinación agrega sus dos recursos. Su verificación y reversión corresponden al paquete ensamblado.
- El índice y la precaché piden las dos hojas de OT con `4.0.0-ot3` y el escritor de Compras con `4.0.0`. La capa visual externa ensayada al cierre es `a67f7ce5c09770dca8cb3ae5fbe1bb46c7e249cf40b5787649eca5870e62ee74`.
- Se verificaron la sintaxis de 126 archivos JS y CJS modificados desde `4748efbb` y la identidad de 886 archivos de fuentes y pruebas de la copia de ejecución, normalizando finales de línea. El inventario registra las exclusiones. No se instalaron servicios ni se sustituyeron las fuentes de 22f.

## Regresión acotada

Node 24.17.0, 833 archivos seleccionados de los 2.257 de la puerta ordinaria, 21 lotes, concurrencia 2 y conexiones externas bloqueadas en el arnés. Se eligieron las rutas de la ronda y las pruebas nuevas según su alcance. Quedaron fuera de estos lotes 1.424 archivos. No se ejecutó la puerta completa ni se hicieron pruebas de facturación, servicios del usuario o producción.

| Resultado del corte | Cantidad |
|---|---:|
| Pruebas registradas | 10.140 |
| Aprobadas | 10.089 |
| Fallidas o canceladas | 0 |
| Omitidas por dependencias de perfil | 51 |

Las 51 omisiones continúan en el total. Las referencias separadas se cotejaron por título y condición. En la copia de `807f3f83`, nueve archivos con sus dependencias locales registraron 86 aprobaciones. Cubren 48 títulos omitidos y el marcador OT_GUARDS9, que con su perfil se convierte en 30 casos. Las dos pruebas de referencia de reglas y vínculo de OT figuran en `compat-e44.tap`, de nueve aprobaciones sobre el corte previo e44d7887. Se comprobó que sus fuentes pertinentes permanecen iguales. No se suman al resultado del congelado.

## Controles adicionales

- El control de lanzamiento del SDK detectó el sufijo no numérico del escritor. Se corrigió la URL, se comprobó el orden de carga y se mantuvieron las pruebas originales.
- El cierre de las 38 fuentes detectó tres divergencias en las hojas de sede. Tras regenerar, 41 controles de orden, compatibilidad y cierre de paquete y 48 de consumidores de proyecciones pasaron en sus respectivos lotes. Ver las [diferencias con el servicio 22f](f7-proyecciones-5c.md), incluidas las dos recepciones rechazadas en el cruce de Coordinación.
- Se conservó el control histórico de comparación del selector, que exige el recorte anterior al paginado. La referencia histórica 9d6298f9 pasa sus siete casos. Compararlo literalmente con la interfaz actual falla por el paginado y las diferencias visibles aprobadas. Para la interfaz actual se aplica `test/selector-render-parity-v4.test.cjs` con sus contrastes negativos. No usar la versión actual como su propia referencia.
- En Chrome aislado sobre el corte congelado y la capa A67F7CE5 se verificó la carga del paquete y el detalle de Compras en dos anchos, con bloqueo de registro sin proveedor. La [matriz de recorridos](matriz-chrome-807.md) distingue las pruebas de versiones anteriores. La prueba de Compras con Service Worker bloqueado no acredita instalación o actualización de caché en dispositivos.

## Registro de evidencia

Los archivos privados son externos a Git. En `round20-ade402b6`, `release5c-0.tap` a `release5c-800.tap` avanzan de 40 en 40. Los controles adicionales están en `rc20-4748efbb`.

| Registro | SHA256 |
|---|---|
| cases-release5c.json | F752E40FC1E2BCD912D0DCE1C8645C8933B89D576958444A03B9BF721F8299A3 |
| release5c-coverage.json | 64DA990773FA04C3495FF863210D14CA13E5554731F7A038941E23526DC2DCDB |
| rebuilt38.tap | 48633A7846158B8B5F8B7366FABE721AACD504E0F4ACBAD62B2CA0E144DECA12 |
| canonical5c.tap | 390CE2942290037E3DF9CF263F2FFD8F6998183AFDEF66C8B81B969413B2D802 |
| profiles-final/summary.json | 024225ADF25E50025889EEC1CDE839313005F9027FF9E8D1E7A3293FA5CBA3B1 |

La [matriz de salida y reversión](matriz-candidata-limitada.md) mantiene las condiciones de bloqueo. No borrar intentos para liberar una operación ni usar una aprobación técnica como permiso de publicación.
