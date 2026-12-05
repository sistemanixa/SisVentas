# Lector NFC · candidata Android web

El titular pidió máxima prioridad e integración en el menú + de celular/tablet, conservando la estética y publicando para su prueba física. Se revisaron los ZIP de proyecto Android y APK, sin ejecutar su workflow ni publicar/instalar el APK.

La conversión conserva el algoritmo Kotlin: bytes originales hex, orden inverso de bytes y decimal sin signo del inverso. BigInt conserva precisión, incluso mayor que Number.MAX_SAFE_INTEGER. No accede al contenido de la llave ni escribe NFC; no guarda lecturas en Firebase, localStorage, logs o URLs. Clipboard sólo por clic. El formulario manual admite el hexadecimal original de la app.

La lectura usa NDEFReader.scan por gesto del usuario, con abort al cerrar/ocultar/cambiar sesión o página, un intento de máximo30s y sin sondeos. ChromeAndroid puede leer etiquetas NDEF y entregar serialNumber si está disponible. No equivale al ReaderMode de Android del ZIP que obtiene Tag.id sin NDEF. Llaves no compatibles o sin identificador no producen números inventados. Safari/iPhone no quedan acreditados; el titular priorizó Android después de conocer el límite. La lectura física y el tipo de llave del titular sólo pueden comprobarse en su equipo.

Fuentes oficiales: https://developer.chrome.com/docs/capabilities/nfc y https://developer.android.com/reference/android/nfc/Tag.

Pruebas:7 unitarias de UID/permisos/cancelación/timeout,3Chrome aisladas390/768 más retorno a1280; menúreal+, copia exacta, Tab, Enter sobre cierre, Escape, scroll/foco, unsupported y manual sin escrituras de negocio. Primeros rojos encontraron foco que escapaba por controles de details cerrado y retorno prematuro antes de liberar la pila; corregidos sin relajar aserciones. Capturas locales revisadas; no prueba NFC físico. Puerta general y publicación pendientes.
