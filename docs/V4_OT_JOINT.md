# Derivación conjunta de OT en revisión

Base 367c9efa. Montaje explícito, sin registro de rutas ni cambio de permisos. Una instalación previa sin joint conserva el camino anterior y no obtiene la garantía nueva.

SVOTJointV4.create(send) requiere purchase-canonical-projections cargado. SVOTDirectHost.install recibe joint y expectedCutId. El cliente conserva su comprobante de operación y envía únicamente intención, líneas, fecha, revisión, corte e impresión SHA de la propuesta. El cliente nunca envía un mapa arbitrario de escrituras al servicio. Tras seleccionar joint no se usa fbUpdate ante un error.

El servicio ot-joint-commit-v4.create requiere el adaptador canónico, identidad autenticada por solicitud, autorización contextual de OT con estado de cierre real, clasificación de servicios, lector puntual y atomicCommit. authorize debe verificar el acceso a esa OT y usar el lector recibido para las fuentes adicionales. El ejecutor obtiene perfil, configuración y estado de acceso, aplica ot-lifecycle-policy, vuelve a calcular el movimiento desde originales, verifica espejos y deriva registro y cobertura mediante sale-delete-target-projections. Se exige el mismo comprobante de envío y un único resultado condicional con todas las precondiciones, incluidas las lecturas de índice. Sólo SV_OT_JOINT_CONFLICT garantiza rechazo sin escritura. Tras pérdida del acuse se conserva la recuperación de la sesión OT. La tolerancia provisional del reloj es 60 segundos.

Alcance: entrega, recepción de devolución y rendición. No cambia archivo, cierre comercial ni documentos. En Node se usó un almacén condicional síncrono en memoria y actores sintéticos. Pendientes: conectar autenticación y autorización contextual reales, empaquetar los modelos compartidos del servidor, demostrar la condición atómica y sus reglas en Firebase, y validar el montaje antes de activarlo. No hay transacción de raíz ni relectura seguida de escritura libre.

## Exclusión breve para OC

Decisión: bloqueada. LaborGuard obtiene el bloqueo común antes de trabajar y lo cierra al confirmar. El plazo normal configurado es 30 segundos y no representa una medición del tiempo de ocupación. Es un bloqueo compartido, no un bloqueo por SKU. En 367c9efa el camino previo de ot-lifecycle usa fbUpdate y purchase-exterior-direct usa sdk.update. Ninguno adquiere ese bloqueo en su código de cliente. Esto no acredita que Firebase admita la carrera, pero tampoco demuestra exclusión. La protección del escritor tardío de LaborGuard no cubre por sí sola esos dos caminos ni los productores de pagos, cuentas e índices.

Una OC vinculada del ensayo f90 tenía 40 precondiciones, incluidas 17 lecturas sin escritura. Para evaluar una futura exclusión hay que demostrar en el instante de escritura que cada productor de los originales y sus derivados respeta la misma vigencia y que una modificación de permisos o corte impide confirmar. Preparar cálculos fuera del bloqueo, adquirir sólo al confirmar, releer los originales completos y los índices del alcance, rechazar cualquier divergencia y cerrar en la misma escritura protegida. Medir adquisición, tiempo retenido y vencimientos con el transporte real antes de elegir un plazo. Sin esa prueba no se implementó una sección crítica ni se amplió el plazo actual.
## Transporte de revisión y revisiones por origen

Delta para OT-joint-367. Cargar el transporte de recepción existente y ot-joint-session después de las proyecciones canónicas. La instalación explícita SVOTJointV4.install(root,{provider,cutId,confirmCut,signal}) requiere la sesión activa, el permiso del módulo ordentrabajo y el dominio de lectura ordenesTrabajo. El proveedor procede de SVReceiptTransportV4.create con configuración confiable de servicio y base. Sólo expone el envío de la intención. No hay registro automático.

ot-joint-transport-v4.create recibe businessAuth, databaseURL, el Adapter canónico, isService, readAsUser, readFresh y atomicCommit. Atiende exclusivamente POST /v4/ot/materials. El servicio comprueba identidad, permiso de lectura puntual, perfil, directorio y acceso contextual. Para técnicos exige vínculo explícito y asignación por clave. Una coincidencia sólo por nombre requiere revisión adicional. Los errores de conexión y un acuse de otra operación conservan la intención. Los datos de autoridad se vuelven a leer en la preparación y se incluyen como precondiciones.

El transporte es una excepción en evaluación. Falta acreditar el mecanismo de escritura condicional, revisar paridad de todas las condiciones comerciales de la OT y venta relacionada, empaquetar dependencias, validar en Firebase y habilitar el montaje. El ensayo usa solicitudes y respuestas JSON simuladas con funciones de sesión y autenticación canónicas sobre datos sintéticos. No habilita una ruta real.

| Operación ensayada | Revisión observada | Alcance |
| --- | --- | --- |
| Entrega y devolución física de OT | OT y listado incrementan stockFlowRevision y _svListRevision. SKU y espejo incrementan stockFlowRevision y _svReadRevision. Graph incrementa cobertura. | Acreditado en el plan conjunto para registros existentes. |
| Rendición | OT y listado avanzan. SKU y resumen permanecen intactos. | El saldo físico no debe cambiar. |
| Exterior con dos SKU | Una orden nueva pasa de 0 a 1, lista de 2 a 3, venta de 3 a 4 y ambos SKU de 1 a 2 en _svReadRevision. | Las marcas de la venta no se mantienen en todos los circuitos. |
| Recepción vinculada a venta | Costo de 14 a 16 y huella canónica diferente. La recepción avanza _svReadRevision de 0 a 1. | Los demás escritores aún requieren comprobación independiente. |

No sustituir las precondiciones completas por números de revisión. Para cada origen se necesita una generación que distinga borrado y recreación, una versión que cambie con cada escritura relevante y cobertura comprobada de todos los productores. Un índice de referencias no acredita todos los campos económicos.
