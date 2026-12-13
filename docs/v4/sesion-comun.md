# Sesión común de SisVentas v4.0.0

Base de ensayo 99bbfdab · Integración pendiente · Transporte local

## API para Arquitectura

La aplicación crea una sola instancia compartida mediante SVV4Session.bind(window) cuando el entorno está disponible. En CommonJS usar require('./js/core/v4/session').bind(host). La carga del archivo por sí sola no instala escuchas. Repetir bind con el mismo host devuelve la misma instancia.

| Método | Contrato |
| --- | --- |
| capture() | Devuelve el actor inmutable de la generación actual. Falla con SV_V4_SESSION si falta sesión válida. |
| current(actor) | Comprueba identidad de la captura, contexto actual y svCapturarContextoOperacion. Usar antes y después de toda espera y antes de presentar datos. |
| canOpen(actor, moduleId) | Delega en permisoModulo para navegación ordinaria. |
| canRead(actor, domain) | Delega en svPuedeLeerDominio con el nombre lógico, por ejemplo ordenesTrabajo. Mantener además los filtros de propiedad de cada documento. |
| canWrite(actor, action, context) | Comprueba una acción existente mediante tienePermiso. Excluye Ver como. Usar el nombre del catálogo de acciones y el contexto exigido por cada operación. |
| privateAvailable(actor) | Solo consulta la disponibilidad en memoria del portal privado. Nunca entrega datos ni inicia solicitudes. |
| invalidate() | Descarta la captura y aborta su señal. También se puede llamar desde una transición del host sin evento. |
| dispose() | Retira las escuchas compartidas. Reservado al dueño de la instancia. |

El actor contiene uid, role, name, epoch, permissionRevision, viewing, generation y signal. Conservar la referencia original en memoria. No persistir ni enviar el actor completo. Una revisión ausente se expone como null. Si el protocolo requiere una revisión válida debe seguir exigiéndola.

## Mapa para el registro central

IDs propuestos para el responsable de js/core/v4/operation-registry.js. El prefijo usuarios agrupa el ciclo de sesión y no exige acceso al módulo de administración de usuarios. El adaptador no mantiene otro registro. Las demás familias reutilizan esta dependencia.

| ID | reader | writer | dependencies | transport | fuente |
| --- | --- | --- | --- | --- | --- |
| usuarios.capturar-sesion | capture, current | Ninguno | fbApp, fbDB, fbAuth.currentUser, currentUserUid, currentRole, isAuthenticated, PERMISOS_ROLES, svCapturarContextoOperacion | local | js/core/v4/session.js y funciones del cliente activo |
| usuarios.invalidar-sesion | current | invalidate y dispose, solo memoria | document, AbortController, época de sesión y eventos del host | local | js/core/v4/session.js |
| usuarios.consultar-acceso | canOpen, canRead, canWrite | Ninguno | permisoModulo, svPuedeLeerDominio, tienePermiso, SISVENTAS_PERMISOS_ACCION | local | js/core/domain-read-policy.js, js/modules/action-permissions.js y cliente activo |
| usuarios.consultar-portal-privado | privateAvailable | Ninguno | SVPrivateFinancePortal.allowed | local | js/modules/private-finance-portal.js |

## Fronteras de integración

| Consumidor existente | Lector y escritor que deben conservarse | Dependencia pendiente del módulo |
| --- | --- | --- |
| Reclamos | js/core/claim-document-adapter.v1.js usa readFresh, compareAndUpdate y compareWithCoverage | Pasar capture y current directamente. En allowed mapear cada operación a su acción real. Se ensayó remote-close con soporte.resolver y el dominio reclamos. |
| OT e inventario | js/core/stock-clean-ot-adapter.v1.js usa readFresh y update. js/core/stock-clean-ot-patch.v1.js exige autoridad y revisión | Conservar corte, controles de versión, lecturas confirmadas, permisos sobre la OT y accessVersion obtenida por el flujo autorizado. El actor común no sustituye la autoridad del protocolo. |
| Compras de exterior | js/core/purchase-exterior-direct.js conserva sus lecturas, protocolo y escritor existentes | Mantener ready, autorización del servicio y validación de revisiones. |
| Gastos Personales | js/modules/private-finance-portal.js controla allowed, request y analyzePDF | Mantener la comprobación del titular en servidor y el ciclo propio del portal. El dominio gastos se refiere a la empresa. |
| Servicios privilegiados e integraciones externas | js/core/service-auth.js y clientes específicos | Conservar los servicios existentes, sus controles de servidor y su transporte original. El módulo común no realiza solicitudes. |

## Invalidación y operaciones en curso

Los eventos sisventas:session-ready, sisventas:session-ended, sisventas:session-changed, sisventas:role-changed, sisventas:permissions-changed, sisventas:database-changed y firebase-ready retiran la captura. Tras session-ended se espera session-ready. Los cambios sin evento se detectan al volver a comprobar la sesión, sin temporizadores. Para una transición silenciosa que sale y vuelve al mismo valor entre dos comprobaciones, el host debe emitir el evento correspondiente o llamar a invalidate().

Vincular las tareas cancelables a actor.signal y descartar respuestas tardías. Antes de enviar una escritura, revalidar la sesión, la acción y las condiciones del documento. En Ver como toda mutación queda prohibida, incluso si la acción del rol consultado permite escribir. Si un envío ya salió, conservar el mecanismo de recuperación por comprobante. Una cancelación local no demuestra que el servidor haya descartado la escritura.

## Verificación

Desde la raíz del proyecto ejecutar node --test --test-isolation=none test/v4-session.test.cjs test/domain-read-policy.test.cjs test/private-finance-bootstrap.test.cjs. El ensayo usa datos ficticios y las funciones del cliente activo mediante test/helpers/app-functions.cjs. No cubre el despliegue, una sesión de navegador real ni la autorización remota. No se modificaron el arranque, el cliente activo, el registro central ni la caché.
