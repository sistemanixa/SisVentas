# Baja de Clientes en servicio local de ensayo

Sólo para datos ficticios completos en un directorio privado nuevo. El servicio es la única autoridad sobre su SQLite. La sesión la suministra el anfitrión de confianza y conserva la misma referencia mientras siga vigente. Nunca se toma del formulario. El ejemplo ejecutable está en test/v4-client-delete-coordinator.test.cjs.

```js
const host = open({mode:'v4-fictional',directory,session,seed:{kind:'v4-fictional',data}})
const api = create({...host,storage})
const review = await api.preview(api.request({scope:'grupo',groupKey}))
// Tras confirmación explícita del administrador
const result = await api.confirm(review)
```

Para un domicilio usar {scope:'domicilio',groupKey,clientKey}. Al reiniciar omitir seed y conservar el diario del controlador. Ante acuse incierto consultar api.resolve() y comprobar api.backup(receipt) con el mismo UID. El cliente recibe el comprobante y nunca el archivo. El servicio admite preview, cancel, confirm, resolve y backup. La inactividad de dos sedes por sí sola nunca dispara el borrado.

Cada solicitud toma BEGIN IMMEDIATE. La revisión, el permiso explícito de administrador, la identidad, el reinicio de acceso y la vigencia se controlan dentro de la transacción. Se consultan dominios separados, algunos completos, sin lectura de raíz. El plan se recalcula bajo exclusión y se verifica contra la vista previa. El guard genera los derivados de cuenta. Originales de negocio, marcadores ficticios actuales y heredados, revisión nueva, destinos y recibo se confirman juntos. Los índices se derivan de las fuentes. La copia interna se complementa con la instantánea independiente descrita abajo.

## Activación bloqueada

El servicio carece de transporte RTDB y de control sobre otros escritores externos. La prueba SDK anterior denegó la lectura del ancestro común y el update directo carece de comparación de revisión. No usar ese camino. Para habilitar una integración se requiere autoridad exclusiva efectiva sobre todos los escritores concurrentes, cobertura comprobada, sesión de servidor vigente, almacenamiento protegido y restauración verificada, confirmación condicional atómica y validación del Tester por versión y rol con limpieza inversa. Quedan fuera las cascadas de ventas y OT, facturación y cualquier cambio de permisos. No se conectó interfaz ni se habilitó el servicio.


## Restauración independiente de ensayo

En open se puede indicar vault como ruta absoluta privada del servicio. Por defecto es directory/vault. Con BEGIN IMMEDIATE ya adquirido y antes de mutar, otra conexión de sólo lectura copia la base SQLite completa mediante backup. Se verifica la integridad, la vista previa, el titular y la revisión. La huella del archivo se vincula al UID, al intento y a la revisión en backupHash. El archivo se sincroniza y comprueba otra vez antes del commit. Una caída previa puede dejar un archivo sin recibo. No se debe restaurar ni interpretar su existencia como confirmación.

El servicio conserva por separado el recibo confirmado y de confianza obtenido con resolve y comprobado por backup. Conservarlo fuera del mismo medio que la base. El UID debe provenir de la identidad autorizada del servicio. La siguiente utilidad privada no autentica sesiones ni acepta solicitudes de interfaz. La huella comprueba integridad frente al recibo confiable y no constituye una firma.

```js
const {restore} = require('./cotizador/client-delete-snapshot-v4')
const file = restore({mode:'v4-fictional', vault, destination, receipt, uid})
```

El directorio destination debe ser absoluto, nuevo y con padre existente. El resultado recovered.sqlite es para inspección de sólo lectura. No sustituir la base activa ni reejecutar la revisión preparada incluida en la copia. Si hay una interrupción durante la extracción usar un destino nuevo. Los comprobantes históricos anteriores a esta ampliación sólo acreditan el archivo interno.

La regresión interrumpe Node antes y después del commit y compara todas las filas de records, incluidos índices, terceros y marcadores ficticios, con la imagen previa. También verifica que la base activa no cambie durante la extracción y que un archivo truncado no pueda acreditarse. El ensayo usa disco local y no cubre pérdida física conjunta, corte eléctrico, protección de un repositorio remoto ni retención. La copia agrega espacio y tiempo proporcional al tamaño completo de la base bajo bloqueo. Sólo para fixtures ficticias.

## Revisión de la vía Firebase en c440af70

El ensayo anterior de test/helpers/client-delete-native-lab.cjs con reglas de laboratorio 14968e98 registró una edición concurrente de revisión 2 a 3 y PERMISSION_DENIED al leer sisventas, con cero transacciones. No se repitió. El cliente directo no puede acreditar una comparación atómica sobre ese ancestro. No usar update como alternativa.

En cotizador/labor-guard.js el servicio adquiere una reserva y agrega recibo y liberación al mismo lote. En cotizador/labor-rtdb-store.js el envío PATCH depende del control de la reserva en destino. Por sí solo no compara todas las fuentes de Clientes. Antes de conectar se requiere evidencia de que cada escritor de fichas, grupos, marcadores y dependencias respeta esa reserva hasta confirmar, con autorización vigente y cotejo de revisión, recibo y respaldo comprobables. Incluir altas concurrentes y propietarios anteriores, y comprobar la exclusión también en escritores heredados. Sin esa garantía se mantiene la baja definitiva bloqueada. No se cambiaron permisos, reglas ni transporte.
