# Conexiones de negocio de SisVentas

Base bd33612f. El HTML y la lista SHELL cargan los módulos de negocio. El arranque de OT queda desactivado por defecto. El ensayo usa datos inventados. No requiere Java, Chrome, credenciales ni acceso a producción.

## OT

SVOTDirectBootstrap escucha sisventas:session-ready. Para instalar el puente se necesita SVOTDirectConfig con enabled estrictamente true, databaseURL igual a la URL de la aplicación y cutId técnico esperado. Esta entrega no establece esa configuración. Sin ella no se consulta la base al iniciar sesión. Si está presente se verifica por lectura vigente que sisventas/config/stockFlow contenga schema 1, ready true y ese mismo cutId. El puerto comprueba el identificador en las siguientes lecturas del marcador.

El cierre de sesión, otro usuario de Auth, un cambio de rol, firebase-ready o sisventas:database-changed retiran la instancia y cancelan el arranque en curso. Un reemplazo de base fuera de esos eventos se comprueba al abrir la OT y en las operaciones. Si se sustituye una base desde el host, emitir el evento de cambio antes del reemplazo y session-ready al terminar la preparación del nuevo usuario. Tras el retiro no hay reenvío por servicio de movimientos físicos. Los documentos y el cierre comercial conservan sus flujos vigentes.

El bootstrap utiliza SVOTDirectHost.install. El módulo requiere una sesión Firebase autenticada, una misma aplicación para Auth y Database, lector SVOTFirebaseRead, SVStockCleanOTSession, SVOTLifecycle y almacenamiento de sesión. Ver test/ot-direct-host.test.cjs y test/stock-clean-ot-recovery-ui.test.cjs. El lector usa GET de RTDB para obtener el original vigente. La escritura usa fbUpdate. Directo significa acceso a Firebase sin pasar por el servidor comercial.

SVOTLifecycle.route(kind) informa la ruta antes de preparar. Una vez instalado, delivery, custody y return usan el puente. Un fallo de lectura o escritura física no provoca otro envío por servicio. Al perder respuesta usar resolve(ot). Si el certificado o puntero fue reemplazado y el resultado es unknown, no despachar otra entrega o devolución automáticamente.

El cierre comercial close conserva GET /ot/ciclo/disponible y POST /ot/ciclo. Sin instalación explícita también los usan las operaciones físicas. En js/core/financial-commands.js continúan las rutas /operaciones/ot para crear desde venta, preparar una eliminación, eliminar, conservar vínculo, comprobar disponibilidad y corregir producto instalado. Falta integrar esas operaciones con relaciones, proyecciones y confirmación. La prueba de la interfaz con transporte local no acredita el inicio de sesión real.

## Órdenes de compra

SVPurchaseOrderReceiptSession.create exige database, activeDatabase, sessionStorage y los puertos del adaptador. El identificador se deriva del host HTTPS. Una instancia retirada no puede confirmar aunque conserve el mismo nombre de base. Preparar, confirmar una vez y resolver mediante la clave de orden si la respuesta fue incierta. El almacenamiento de pestaña no excluye otras pestañas.

Para venta vinculada, inyectar projectSale de SVPurchaseOrderSaleProjection.create. El adaptador le pasa changes con originales y resultados definitivos de orden, productos y venta. Verifica las huellas contra los cambios preparados. El proyector recalcula la recepción y compone relaciones, páginas comerciales, cuentas e índice de estructura. Los modelos canónicos del servidor están disponibles en Node. En el navegador, purchase-canonical-projections.v1 se carga antes del proyector de ventas. Sus nueve interfaces se verifican frente a Node y las huellas de las 38 fuentes están en scripts/lib/purchase-canonical-projections.sources.json. Si faltan dependencias la operación se rechaza.

Faltan el enlace de la interfaz a esta sesión y compareAndUpdate que compruebe todas las precondiciones en la misma operación. Lecturas previas y un update incondicional no satisfacen el contrato. Verificar marcas de tiempo e identidad del comprobante con Firebase. La implementación vigente de borrado y anulación todavía utiliza /compras/ordenes/eliminar y /compras/ordenes/anular, con /laboral/capacidades.

## Reclamos

SVClaimDocumentAdapter.create recibe lectura vigente, captura y verificación de sesión, autorización por acción, generador de ID y compareAndUpdate. prepare recibe claimKey, expectedHash y kind. Para note también recibe note. Se admiten diagnose y remote-close. commit consume una sola vez el identificador de preparación y exige respuesta con el ID enviado. resolve comprueba las huellas de documento e índice. Al suministrar pendingStorage y databaseId, el adaptador registra la intención antes de enviar. Sólo persiste identificador, tipo y huellas, con clave por base, usuario y reclamo. En la misma pestaña puede recuperar el acuse al recrear la sesión. Sin ese almacenamiento la intención permanece en la instancia. Falta montar la sesión en la interfaz.

close-unresolved exige además el resolvedor de vínculos y compareWithCoverage. El transporte debe revalidar de forma atómica tanto los originales como las consultas inversas de ventas y OT. Sin ese puerto y el validador de cobertura completo queda bloqueado. En el navegador, SVClaimDerivedCoverageBrowser valida con WebCrypto las pruebas suministradas por readDerived. Sigue pendiente enlazar la lectura real de las relaciones y el transporte condicional. No se habilita cierre de visita con operaciones financieras. Eliminación y desvinculación aún usan /comerciales/reclamos/eliminar. Quedan fuera de esta entrega generación y reparación con escritura de venta y OT, cobros y cascadas.

## Exterior

El compositor purchase-exterior-cancel-projection prepara las hojas y condiciones de la lista y sus hijas. No escribe. SVPurchaseExteriorPorts.create recibe el SDK del host y capture, current y canCancel. plan requiere listKey, expectedHashes, operationId y at. Lee originales y resúmenes, comprueba la cobertura del grafo antes y después y busca una orden por lista con listaMaterialesId y límite 1. Solo null acredita una consulta vacía. La lectura del SDK no asegura vigencia de servidor. Al confirmar deben revalidarse en forma atómica las consultas de ausencia, las condiciones del grafo y las huellas de los documentos. Pendientes la escritura y el acuse, por lo que readyToCommit permanece en false. La reutilización de una venta reunida conserva POST /compras/reunir/reutilizar en js/modules/purchase-gather-runtime.js. Esta entrega no sustituye los servicios de cotización o proveedores.
