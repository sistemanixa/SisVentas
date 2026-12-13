# Agenda v4 y conciliación de pantallas

Base b6eddb13 con Agenda. Cargar js/core/v4/agenda-controller.js y luego js/core/v4/agenda-bootstrap.js después de la aplicación, el registro, la sesión, GuardedWrites, AgendaTimeLayout, OTFields, stock-model-digest.js y ot-firebase-read.v1.js. Incluir ambos en SHELL. El bootstrap instala una vez por ventana tras session-ready o cuando ya existe una sesión válida. Vincula cambios de sesión, base y permisos, y retira el controlador al salir. No instalar manualmente otro host. La sesión compartida conserva su propietario.

|Registro|Lector y acción|Escritor y condiciones|
|---|---|---|
|agenda.consultar|fbCargarAgenda y agGetTodosEventos conservan rango, filtros, agenda interna y OT. navigate delega calendario y paneles.|Ninguno. La instalación no abre una segunda suscripción.|
|agenda.guardar|agAbrirNuevoEvento y agGuardarEvento. prepare congela formulario y clave por intento.|SVGuardedWrites.createRecord en sisventas/agenda/{key}. Exige agenda.crear, sesión, página y formulario vigentes.|
|agenda.reprogramar|agGuardarReprogramacion, OTFields.load/current, AgendaTimeLayout.overlaps, vacaciones y confirmación del solapamiento.|OTFields.save del grupo programacion conserva el escritor de OT, su auditoría y comprobación de ot.editar. Requiere agenda.reprogramar. No mueve stock.|
|agenda.eliminar|Si existe una acción de eliminación declarada, revisa original independiente y pide confirmación.|Con esa acción exige permiso vigente y removeRecord. El catálogo de esta base carece de agenda.eliminar. El montaje conserva la función anterior y la autorización de Firebase sin derivar permisos de creación.|

La selección de OT, la disponibilidad y el solapamiento se revisan antes del guardado. No hay exclusión atómica entre calendarios. La intención del alta se guarda antes de enviar en sessionStorage por origen de base y UID, sólo versión, clave y huella SHA-256 canónica. La recarga o vuelta de conexión verifica una sola ruta de evento mediante GET autenticado sin caché. El lector compartido expone createAgenda con alcance separado del lector de OT. No habilita lecturas adicionales en create. Se exige coincidencia completa. SVAgendaBootstrapV4.bind(window).resolve() permite verificar de nuevo sin reenviar. Ante ausencia, datos divergentes, sesión retirada o respuesta denegada se conserva el pendiente. El cierre de pestaña o la limpieza de sessionStorage pueden perder la intención. No hay exclusión entre pestañas ni acuse de borrado por ausencia. Una intención corrupta requiere revisión y bloquea nuevas altas. Las pruebas de recarga recrean el contexto JS y usan transporte simulado.

## Cruce de navegación

Ejecutar `node scripts/v4-screen-cross.cjs ARCHIVO_JSON_QA` con la evidencia privada de navegación de la misma versión de index.html. Se aceptan LF y CRLF. La salida compara nombres literales y muestra coincidencias de handlers. No copia fuentes ni concede permisos.

En 99bbfdab se encontraron 41 coincidencias exactas de 44 páginas. Stockoficina, historialcliente y coberturasalarial quedan sin correspondencia automática. Distribuidora es portal virtual. Procesos, tareas y sesión tampoco tienen página homónima. Hay 40 elementos secundarios y 844 referencias a handlers. Servicios, historialcliente y tablero carecen de entrada literal. Agenda tiene 16 referencias inline y cuatro operaciones. Sólo agGuardarEvento aparece directamente en el cruce de los cuatro extremos, los demás requieren la traza del panel o del cargador.

QA abrió 42 pantallas sin errores registrados y dos con errores de la prueba de escritorio en Oficina y Gastos. Esa corrida previa al controlador no prueba el nuevo montaje. El ensayo del controlador usa Node y VM con sesión, motor, modelo de OT y cálculo horario genuinos y transporte en memoria. No acredita permisos reales, SDK remoto, desconexión durable ni formularios en dispositivo.
