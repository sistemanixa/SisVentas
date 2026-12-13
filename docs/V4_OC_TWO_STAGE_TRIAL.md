# Ensayo aislado de recepción y recuperación comercial

El escritor existente registra la solicitud y aplica en una escritura de negocio los originales, los resúmenes operativos y la marca pendiente. Los índices comerciales se completan después. El camino limpio exige stockFlowRevision y rechaza campos heredados mezclados. La cantidad nueva admite hasta dos decimales y los costos conservan su precisión. Sin revisión física sigue vigente la compatibilidad anterior.

El servicio interno purchase-receipt-projection-recovery-v4.create({store,guard,enabled}) queda sin registrar. Con enabled explícitamente verdadero, recover() acepta solamente la recepción pendiente única con identidad y evidencia concordantes. Invoca al proyector existente y verifica su comprobante, la conservación del recibo de negocio, la limpieza técnica y la disponibilidad de índices. Un fallo deja la operación para verificación. Nunca se reenvía la recepción.

Para consultas internas, ejecutar consistent(load) antes de devolver datos. El callback debe limitarse a leer y entregar el resultado sin publicarlo. Si cambia la cabecera o la configuración durante la consulta, descartar el resultado. Las pantallas que omitan esta protección requieren revisión independiente.

Antes de habilitar faltan la prueba nativa de admisión de las hojas de revisión física, el montaje del recuperador y la comprobación de todos los lectores y del corte de datos. Las pruebas usan almacenamiento sintético. No hay cambios de permisos ni activación.
