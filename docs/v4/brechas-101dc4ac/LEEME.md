# F1 y F8 · registro de brechas operativo

Corte Git 101dc4ac. Inventario de las 114 operaciones pending en 61 casos. Ninguna se da por aceptada. Los 56 ID P0 incluyen tres fiscales excluidos. El estado pending es una condición del registro, no una lista de 114 fallos observados.

## Lectura

- JSON conserva ID, caso, equipo, prioridad, transporte, exclusión, condición documentada, alcance de ensayo, admisión, montaje, escritor, cobertura localizada, activación, aceptación por rol, siguiente acción y referencias. El resumen agrupa los totales del corte. El criterio histórico se conserva como antecedente. Prevalecen el alcance y las exclusiones actuales.
- 99 entradas ordinarias, 9 con efectos externos o difusión excluidos, 3 fiscales y 3 sin acción productiva autónoma. Las nueve restricciones no eximen del control local. La prohibición de facturar, publicar, contactar servicios, alterar usuarios o permisos reales y enviar mensajes rige en todas las filas, incluidos enlaces y chat. Los tres casos sin acción autónoma son tareas.consultar (política), balancecompra.joint-split (retirada) y sesion.diagnostico (sólo local).
- 48 filas tienen apoyo local identificado por grupo, 62 referencias de código, una sólo política y tres exclusiones fiscales. Los ensayos no se ejecutaron. Una referencia a un ensayo de grupo no acredita que ejercite cada botón o rama. La ausencia de referencia tampoco prueba ausencia de pruebas. «Sin defecto demostrado» significa falta de evidencia para atribuir un fallo, nunca conformidad.
- El transporte es el de entrada registrado, sin inferir permisos efectivos. Se excluyen los dos borrados fiscales aunque el revisor original proponga Firebase. En sesion.verificar-pendiente prevalece servidor por consulta de comprobante, sin atribuir red al almacenamiento local. Son las tres diferencias detectadas. El contrato de aceptación por rol exige matriz real de permisos por versión y acción, rechazo de actores sin autorización y retiro al cambiar contexto, antes y después de cada espera. No hay lectura de roles reales en este inventario.

## Prioridad de resolución

1. Compras y Clientes. Las pruebas SQLite de revisión, reinicio y restauración no validan automáticamente la admisión comercial. La cadena parcial con baja de sede y grupo del incremental 221FA910 sobre 4c76eab7 usa un cliente ajeno a la compra. No utilizarla como evidencia de baja del comprador. Probar esa variante, veto si aparecen vínculos y recuperación de ambos índices sin pérdida. Conservar autorización de servicio, exclusión de escritores previos, prueba de sesión, revisión firmada y consulta sin reenvío. Ver docs/v4/activacion-oc-coordinada.md y docs/v4/activacion-baja-coordinada.md. Las restricciones de ensayo F4 se ven en test/helpers/f4-point-resume.cjs:66-77.
2. Productos y Exterior. El fallback de borrado de Productos sin coordinador carece de comparación de versión aunque haya doble confirmación. El host de cancelación Exterior sólo ofrece revisión. No confundir con descarte de borrador. Exigir proveedor condicional probado contra alta concurrente de OC antes de habilitarlo.
3. No sumar dos coberturas por remito manual y su alias OT. No reponer Separar ni transformar la desvinculación aislada en un borrado. Conservar diarios históricos y probar recuperación con evidencia. Procesos usa el seguimiento embebido. Tareas conserva política sin lector identificado.
4. F8. Confirmar por versión, rol y excepción efectiva. Registrar operación, relectura y recuperación, cambios esperados, rechazo sin efectos y limpieza inversa de datos dependientes. Si faltan permiso de ensayo, trazabilidad o prueba de limpieza, dejar pendiente. No iniciar acciones prohibidas.

## Cómo contrastar el corte

Consultá [el inventario por operación](inventario.json) y [los totales](resumen.json). Las líneas de código corresponden a Git `101dc4ac`. Para localizar las referencias del checkout actual usá `node scripts/v4-coverage/current-references.cjs`. El test `test/v4-current-references.test.cjs` coteja identificadores y canales. Si cambia una decisión, conservá este corte y documentá el cambio en el siguiente.
