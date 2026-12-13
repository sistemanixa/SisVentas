# Puertos comerciales v4

Base `99bbfdab`. IDs propuestos para el registro central. La candidata integra observaciones de Ventas y Presupuestos. Domicilios sigue pendiente de cobertura completa de OT.

| Operación | Lector | Escritor | Transporte y dependencias |
| --- | --- | --- | --- |
| `detalle.editar-observacion` | `SVLaborWrites.atomic` lee el original de `sisventas/ventas/{key}`; el formulario aporta su base completa | Nuevo `SVV4SaleObservationEdit.create(root).save()` envía sólo la hoja `observaciones` por el escritor coordinado | mixed. Identidad Firebase, permiso `ventas.editar`, responsable, revisión/época y `SVGuardedWrites.equal`; servidor `/laboral/escritura` conserva verificación de hash y proyecciones. |
| `detalle.editar-venta` | `SVCommercialOwnership.prepare('ventas')`; ficha propia puntual o preparación autorizada histórica | `SVSaleWriter.save` con `SVGuardedWrites.save`; `SVSaleWriter.commit` para cambios coordinados | mixed. `SVSaleCosts`, `SVCommercialDocument`, autoría, precios, descuentos, productos verificados y vinculaciones de origen. La edición de observaciones no reemplaza este flujo. |
| `presupuesto.editar` | `SVCommercialOwnership.prepare('presupuestos')` | `pptoPersistirGuardar` usa `SVCommercialDocument.preserve` y `SVGuardedWrites.save` | mixed. Estado de aprobación, permiso, autoría original, base completa y acuse con `confirmWrite`. |
| `clientes.editar` | `fbCargarClientes` y selección de ficha usada por `guardarClienteDesdeModal` | `fbGuardarCliente` usa `fbUpdate` sobre el punto existente | mixed. Contexto del formulario, permiso y estado de coordinación de cuentas. Queda pendiente evaluar concurrencia sobre domicilio, referencias y proyección de identidad. |
| `cuentacorriente.consultar` | `SVClientAccountReader.browse/account/members/ledger` | Sin escritura | firebase. Configuración, generación y revisión de cobertura por actor, proyección derivada de ventas y pagos, e integración con `SVDataReadiness`. |
| `cuentacorriente.registrar-cobro` | Original de venta más lectura de cuenta autorizada | `SVFinancialCommands.register` | server. Comando financiero y acuse recuperable. Pago, proyección y eventual comisión se conservan en el circuito privilegiado. |
| `ordentrabajo.consultar-venta-origen` | `SVOTSaleOrigin`: referencia puntual o índice comercial; consulta acotada al servidor para el administrativo autorizado | Sin escritura | mixed. Acceso acotado a esa OT, revisión de la proyección y exclusión de archivadas en el lector de origen. |
| `ordentrabajo.agregar-material-a-venta` | Original de OT más venta completa o proyección autorizada de origen | `SVSaleWriter.commit` con `relatedBaselines` y propósito `ot-additional-products` cuando aplica | mixed. Valida ambas bases y mantiene renglones previos, importes históricos y cambios coordinados. |

La edición aislada de observaciones exige UID propio, módulo y permiso de edición, registro completo con responsable ya vinculado y sesión vigente. Un conflicto en el original detiene el comando. El módulo no escribe precios, ítems, autor, fechas, pagos, comisiones, stock ni vínculos. El puerto usado es el escritor coordinado existente, así que la autorización final sigue en el servidor. La prueba ejecuta su lector y serializador reales y simula únicamente Firebase y la respuesta HTTP. No acredita la admisión en producción.

Desde una copia con los archivos en sus rutas relativas: `node --test test/v4-sale-observation-edit.test.cjs`.

## Montaje en el controlador v4

Cargar primero el escritor existente, el módulo de edición de venta y el controlador reutilizable, y después aplicar `app-v4-observation-controller.patch` a la futura aplicación. El diff incluye sólo los controladores de persistencia del formulario de venta y presupuesto. La detección es conservadora: cualquier diferencia de ítems, importes, fecha, aprobación o demás campos dirige el formulario al escritor existente. Los formularios históricos que normalicen otros campos también conservan su ruta actual. El formulario de clientes no ofrece un campo de observaciones y su edición actual sincroniza domicilios y OT: se conserva ese circuito. Cuenta corriente y enlaces de OT tampoco cambian.

La ruta acotada de presupuesto reusa `SVGuardedWrites.save` con base estricta, lo que limita los cambios lógicos a las observaciones. La transacción existente puede serializar el documento bajo CAS. El resultado sigue por el acuse y actualización habitual de presupuesto. Venta envía sólo las dos hojas de observación que usa su formulario y evita el recálculo de precios. En los casos con otros cambios se conservan las reglas actuales de cálculo y auditoría.

Para probar el diff en la copia v4 ya ensamblada: `node --test test/v4-sale-observation-edit.test.cjs test/v4-commercial-observation-controller.test.cjs`. El segundo archivo permite definir `SV_V4_APP` para apuntar a una copia aislada de la aplicación.

## Domicilios y evidencia de edición

`clientes.editar-domicilio` usa la base capturada al abrir el formulario, el escritor `SVLaborWrites.atomic`, el índice de cliente unificado, la sede y las OT abiertas con vínculo inequívoco presentes en la vista. El lector del escritor comprueba sus originales puntuales y manda hashes al servidor. Un cambio de domicilio, de enlace o del original de cliente aborta el conjunto. Se omiten OT archivadas o cerradas y direcciones de instalación distintas. La lista de OT visibles acota el alcance. Este adaptador no acredita exhaustividad para otras OT ausentes ni habilita el escritor coordinado. Los cambios de domicilio en modo sin coordinación quedan detenidos al habilitar este módulo. El endpoint, los permisos finales y las proyecciones del servidor conservan su implementación. Transporte mixed.

La edición acotada de venta guarda la entrada generada de auditoría y los metadatos presentes de edición en el mismo comando. Usa la ruta ordinaria cuando cambia otra evidencia. Dos instancias del controlador sobre el mismo host comparten la exclusión por venta.

Entrega consolidada: `app-v4-commercial-controller.patch`, los tres módulos de `js/core/v4` aquí documentados y los tres tests focales, que usan el helper vigente `test/helpers/active-app.js` por defecto. Cargar `client-address-edit.js` junto con los módulos de observaciones al integrar el índice v4. No cargar ninguna copia privada del escritor existente.
