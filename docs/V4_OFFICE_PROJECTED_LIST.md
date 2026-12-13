# Oficina v4. Ensayo de lectura desde proyecciones

Sobre 39d9125c y compatible con el montaje de OC de 6ec849ee. Este paquete sustituye el candidato de lectura rápida d03b y su primera capa de pruebas de Stock12. No aplicar ambos parches. No requiere modificar HTML, SW, el monolito ni las reglas.

## Contrato

|Operación|Lector|Escritor|Dependencias|
|---|---|---|---|
|productos.consultar-stock-oficina|Office.list y Office.detail|Ninguno|Acceso vigente al módulo, configuración operativa, resumen de inventario y autorización al finalizar|
|productos.consultar-procedencia-stock|Procedencia e historial del servicio actual|Ninguno|Identidad del producto y permisos existentes|
|productos.ajustar-stock-oficina|Detalle con comprobación doble de producto y original|Office.save existente, sin cambios|Confirmación y autoridad del recuento siguen fuera de este ensayo|
|productos.registrar-recuento|Modelo físico del recuento|Sin cambios en este paquete|Requiere resolver el rechazo de emulador antes de habilitar|

El servicio por defecto conserva la comprobación de original, espejo puntual y original final para cada saldo disponible. Ni la presencia de metadatos ni un parámetro del cliente habilitan la vía rápida. La opción interna projectedList debe ser estrictamente true al crear el servicio de ensayo. El detalle siempre revalida el original.

La variante de lectura rápida consume una única colección de resúmenes en modo compacto. Exige cobertura de versión 1, estado de fila y revisión. Una forma heredada queda en revisión sin publicar asignaciones. Sin evidencia, el resultado es pendiente. La cobertura describe la base proyectada y no puede detectar por sí misma una escritura concurrente que haya omitido actualizar el espejo.

## Productores aislados

El modelo compartido de Oficina proporciona withProjection(Operational). Delega summary, plan y parseIndex a los métodos canónicos. La instancia devuelta adjunta metadatos sólo al espejo físico y conserva las máscaras sin emitir contenido privado. El productor ordinario, el paquete canónico de OC y los lectores de la aplicación quedan intactos. La variante no se registra automáticamente.

Antes de activar deben verificarse todos los productores, el recálculo controlado de los espejos y de la cobertura, la consistencia de la escritura física y sus derivados y el rechazo de permisos insuficientes. Repetir pruebas de concurrencia, emulador y navegador. No se autoriza una migración.

## Verificación

Ejecutar con Node las familias commission-native-production-preservation, v4-office-stock-read-server, v4-office-projected-list y v4-office-count-writer. SV_OFFICE_READ_BASELINE_ROOT puede apuntar a una copia e99f10c7 con el lector histórico y sus dependencias. La comparación verifica los hashes de ambos originales. El tiempo y los bytes son de memoria sintética. La lectura incluye autoridad y revisión final. Stock12 invierte sólo los bloques nuevos comprobados y conserva las comprobaciones del contador, del lector anterior y de las versiones históricas.
