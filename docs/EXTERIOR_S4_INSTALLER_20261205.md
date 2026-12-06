# Instalador S4 aislado

`scripts/lib/purchase-exterior-close-direct-rules.cjs` exporta `build(input)`.
Recibe el resultado actual de V3 y del instalador de borradores separados; no
reconstruye V3 ni reemplaza sus garantías legacy. Devuelve una copia, sin IO.
Componer después los grants SourceShape y finalmente Service (allowlist revisada
por el coordinador). No se autoriza publicación por este documento.

Dependencias semánticas: `purchase-exterior-close-admission-policy.create` con
`V3.identity`; exige todos los callbacks y compiladores inventory/order/ports.
Una API incompleta o una expresión vacía/constante se rechaza durante build.

El recibo contiene el DTO cerrado, grupos y matriz; los cálculos se validan en
los metadatos obligatorios. Las pruebas booleanas sólo enlazan metadatos y sus
selectores. Las fuentes obtienen permisos exclusivamente para hojas escalares
de una lista finita, enlazadas al nuevo recibo. Los contenedores de negocio no
reciben nuevos grants de escritura. `targetsByPath` refleja esas mismas rutas,
incluidos resúmenes; no admite una ruta relativa arbitraria ni objetos opacos.

El encabezado4 convive con encabezados anteriores y rechaza campos exclusivos
de éstos. `accessVersion` admite entero seguro legacy o cadena HEX48, conforme al
generador actual de reset (24 bytes hex); el binding de sesión es semántico.
Los objetos de arrays enlazan clave y slot, requieren predecesor y conservan
`previousSlot` exacto donde corresponde. Se admiten las formas array/map RTDB.

La proyección S4 usa el callback genuino en Graph/Pages/CC, ready y eliminación
de pending/active. No modifica recibo, borrador ni originales de negocio.
La lectura del recibo continúa exclusiva del administrador propietario. El
proyector usa el lector OAuth Admin existente, sin nuevo grant serviceREAD.

Validación local: nueve pruebas Node; DTO Wire real, recorrido de todos los
validadores del recibo generado con Graph/SourceShape originales y normalización
RTDB, slots y negativos de API/shape/grants. El arranque de V3 carga sus patrones
existentes (~4 segundos total); los casos nuevos consumen menos de200ms.
Esto no acredita compilación ni ejecución de Rules en emulador, aceptación de
6144 targets o despliegue. Esas comprobaciones corresponden al coordinador.

El JSON completo debe medirse sobre la BASE exacta revisada y el V3 corregido:
el primer intento de composición se detuvo correctamente por el veto de
ClosedLegacy a un grant ancestro de la base; no se eliminó ese veto ni se
fabricó una base alternativa para producir un JSON aparentemente válido.
