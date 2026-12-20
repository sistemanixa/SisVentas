# Actualización del par OT en V3 aislada

Complemento del [contraste de entregas](entregas-entre-pestanas.md). Sólo revisión local. Base f6d65558, versión 3.25.2, con v3-pair.patch SHA-256 210F5ACD83E7718A5D5684502C6722C4F917A9AC65DA76E04FE3965EA334CAE1. El parche modifica dos hojas de cliente. No constituye una publicación. No se asignó un número de versión. N designa una versión numérica de tres partes superior a la última autorizada.

## Última copia de ensayo

Aplicar primero `v3-pair.patch` y después `v3-retire.patch` de SHA256 `3DB322B60EE4B110E63391D8AFBFBC7EB944DB1882F11F53A265E20A84BFE3E4` exclusivamente en una copia de prueba. El segundo cambio invalida la preparación previa antes del envío. Los valores de la tercera columna de `ot-pair3/pins.json` reemplazan a los de la segunda en ese armado.

| Archivo | SHA256 sobre los bytes de la copia final |
|---|---|
| js/modules/ot-lifecycle.js | 44eacd0dc2ffa6cdd5121d09f12bdeaaf27b483d1d8cd1d48f044b633de79cc1 |
| js/modules/ot-material-custody.js | 39086d019c7101ac3d9330985e8db845449c62ff050dbecb16fd32f69b1cba5a |

Las verificaciones de la sección final corresponden al primer armado. Para el segundo, usar la ruta de ot-pair3 y las huellas de esta tabla. El ciclo de V4 cambió en `9d6a14eb`. Ver [resultados y condiciones para el cambio](convivencia-entregas-ot.md).

## Pendientes de armado

| Fuente del corte original | Mantener sincronizado para N |
|---|---|
| index.html 5, 26 y 5781 | Comentario VERSION 'vN-firebase', script inmutable js/core/version.vN.js y aplicación js/app.vN.js. |
| index.html 5755 y 6332 | Sustituir los sufijos 3.22.11 del ciclo y 3.23.8 de custodia por nuevas URL del par, idénticas a las de precaché. |
| js/app.v3.25.2.js 11740 y 11745 | Crear el activo inmutable nuevo con APP_CONFIG.VERSION 'vN-firebase' y entrada de novedades vN. Conservar archivos anteriores. js/app.js es un alias histórico, no acredita la aplicación activa. |
| js/core/version.js y js/core/version.vN.js | Ambos deben declarar window.SISVENTAS_PWA_VERSION igual a 'vN'. |
| sw.js 3, 94, 213, 222–223 y 311 | Cambiar CACHE a sisventas-vN y comprobar el mismo par de URL, la aplicación versionada y los dos marcadores locales. No cambiar recursos ajenos sólo porque compartan el número anterior. |
| sisventas/config/version | Marcador remoto de aviso. Fuera de este ensayo. Sólo tras autorización y disponibilidad comprobada del conjunto completo. No confundir con sv_labor_config/otDeliveryStockVersion, control numérico 1 del servidor. |

## Detección y exclusión

La aplicación V3 compara tres componentes numéricos en _versionMasNueva (12552). Cambiar sólo un sufijo no dispara necesariamente aviso. La lectura de version.js tiene respaldo en index.html (12687–12761). El listener de sesión observa el marcador remoto (12834–12850). Precaución al validar fuera de local, pues la aplicación contempla actualizar por sí misma ese marcador (12658–12664). Esta revisión no ejecutó esos caminos.

Distinguir versión ofrecida de código cargado. Comparar versión de la pestaña, recursos efectivamente ejecutados y controlador SW con el armado aprobado. skipWaiting y clients.claim en sw.js 368–384 no sustituyen JavaScript en ejecución. Una pestaña sin evidencia del par completo queda pendiente, incluso si el marcador nuevo ya se ve. Resolver operaciones abiertas por ID antes de recargar. No borrar almacenamiento para actualizar.

En ensayo controlado exigir consulta de stock antes del selector, veto ante cambio de revisión sin ajuste automático y misma huella de comando al consultar acuse. La marca local no viaja por red. La ausencia de stockProof identifica un comando sin prueba, no la versión del emisor. Su presencia tampoco distingue una mezcla que consultó después del selector. Para cierre exigir exclusión de pestañas antiguas y evidencia de la barrera en todos los servidores. Si algo falla, no habilitar.

## Verificación reproducible de fuentes sin red

Desde Git local con los cortes indicados, en PowerShell, con $pair apuntando al directorio de ensayo ot-pair. Los dos SHA siguientes miden bytes exactos de ese armado y pueden diferir de las huellas LF de [la comparación](entregas-entre-pestanas.md).

~~~powershell
$expected = @{
 'js/modules/ot-lifecycle.js' = '36BD9B5ACA415D352F20CFCC3C506A008732F02F457849CFBB661D46180F67FD'
 'js/modules/ot-material-custody.js' = '39086D019C7101AC3D9330985E8DB845449C62FF050DBECB16FD32F69B1CBA5A'
}
foreach ($file in $expected.Keys) {
 if ((Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $pair $file)).Hash -ne $expected[$file]) { throw $file }
}
git grep -nE 'ot-lifecycle.js|ot-material-custody.js|3[.]25[.]2' f6d65558 -- index.html sw.js js/core/version.js js/core/version.v3.25.2.js
git diff --exit-code 85eea3b3 807f3f83 -- js/modules/ot-lifecycle.js js/modules/ot-material-custody.js
if ($LASTEXITCODE -ne 0) { throw 'Diferencia o corte ausente' }
git ls-tree -r 807f3f83 -- js/modules/ot-lifecycle.js js/modules/ot-material-custody.js
~~~

Comprobación local realizada. Los cinco archivos de ot-pair coinciden con la segunda huella de pins.json. V4 807f3f8390c9e22ce2ea6f5703ebe889f6bd164b y 85eea3b3d511cd8b4b2ff3ba123ad34aef11efce tienen los mismos blobs del ciclo 1b65e58b19dd07b8c2c5f9a5ed004c5f10122362 y de custodia 99b3b224bac82cbe15d8cb89c07680db148343eb. Esta identidad se limita a esas hojas, sin acreditar pestañas, despliegue o configuración.
