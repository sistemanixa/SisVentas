# Clientes y OT · contrato de ensayo exclusivo

Base 2a0db4a0. Ejecutar desde la raíz con `node --test test/v4-client-address-exclusive-trial.test.cjs test/v4-client-service-local.test.cjs`. El caso domicilio del segundo archivo debe seguir bloqueado con cero destinos enviados.

## Alcance de Backend

Sólo memoria privada ficticia. El anfitrión posee la sesión, la imagen y el mapa de propuestas. El llamador recibe prepare({clientKey,address}), confirm(ticket) y resolve(ticket). La identidad ficticia u se contrasta con la del adaptador. La propuesta vincula la sesión, la revisión de permisos, la imagen completa y las OT determinadas por el anfitrión. Un cambio incluso ajeno invalida una propuesta pendiente. El límite de 62 OT deja margen para ficha, índice y grupo en 128 lecturas de usuario.

La coordinación prepara en privado la ficha y sede, campos de OT, auditoría por OT, comprobante y derivados. El proyector de listado genera su revisión una sola vez. Cada destino previsto por Fields.wire se compara antes de publicar. Se exige conservar el original reconstruido. El registro experimental sv_client_address_trial enlaza los eventos por hash. La confirmación revalida autoridad y estado antes del intercambio síncrono de imagen. La recuperación requiere conservar la imagen y el mapa en el mismo proceso.

## Pendiente para Seguridad

Se mantiene el veto vigente. La escritura coordinada de Clientes y la auditoría individual de OT requieren condiciones incompatibles en el candidato actual. Este ensayo no define permisos RTDB ni demuestra admisión de servicio. No trasladar el intercambio de imagen completa a Firebase.

Reservar para Seguridad la validación nativa de un eventual contrato separado con comprobante ligado a actor y operación, rechazo de evento ajeno, revisión concurrente y revocación al confirmar, sin apertura del escritor genérico. No se ejecutó emulador ni se modificaron reglas, aplicación o rutas. La prueba local cubre el modelo y las carreras en memoria.
