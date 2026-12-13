# v4 · Productos, proveedores, catálogo, kits, Oficina y Distribuidora

Base 99bbfdab, rama codex/v4. Aporte para el registro CENTRAL `js/core/v4/operation-registry.js`; este documento NO crea otro registro ni concede permisos. IDs usan módulos exactos de permission-index.modules. Oficina tiene scope runtime `stockoficina`, ausente del array canónico: se reporta como dependencia pendiente, NO se inventa habilitación ni se lo reemplaza silenciosamente por productos.

## Lector reutilizable implementado

`inventory-balance.v1.js`: UMD puro; `inspect({productKey,record,phase,complete})`, `productKey(product)`, `create({capture,current,allowed,getSnapshot})` → `read`, `readMany`, `total`, `retire`. `inventory-balance-consumers.v1.js`: `purchases({getState,...ports})` y `office({getPage,...ports})` adaptan las dos fuentes existentes SIN abrir fuentes, listeners ni guardar datos. Orden: commercial-money.v1 → inventory-balance.v1 → inventory-balance-consumers.v1. Ningún selector nuevo.

| Estado | general | Significado |
|---|---|---|
| known | número >=0, incluido0 | general canónico con stockFlowRevision válida |
| absent | null | clave ausente en fuente explícitamente completa; no implica cero |
| pending | null | feed no cargado o página parcial sin esa clave |
| review | null | identidad ambigua, formato legado o cantidad/revisión inválida |
| denied/error/stale | null | sin lectura autorizada, error o contexto retirado |

enCompra se muestra aparte o null; nunca se suma. producto.stock, disponible de proveedor, code/name/id no sustituyen la FK técnica. Presencia de reservado/consumido/asignaciones/rendicionesOT exige revisión, incluso0. No traduce ni elimina campos. El lector sólo expone general/enCompra/revisión; jamás notas, costos o documentos.

`capture/current/allowed` reutilizan sesión/permisos vigentes del dueño de la fuente, incluyendo usuario, rol, revisión, DB y epoch. El módulo no autentica por sí solo ni permite escritura. Una instancia retirada no revive; crear otra con contexto nuevo. `getSnapshot` es síncrono y ya autorizado; no HTTP/SDK ni fallback desde el lector. `readMany`/total usan un único snapshot. total deduplica SKU y usa Money.quantitySum; complete refiere al conjunto pedido, NO al inventario global ni al alcance de una página. Kit conserva su cálculo exacto actual; recibe cantidades por SKU del mismo lector, no se crea fórmula nueva.

## Aportes al registro central: operaciones y dependencias reales

| ID propuesto | Operación / reader actual | Writer actual | Transporte y dependencias / saldo |
|---|---|---|---|
| productos.consultar-stock | app249 `stockOperativoProducto`, lista/ficha/estadísticas; SisVentasCompras.state.inventory cargado desde compras_resumen | ninguno | firebase/local; general, loaded/errors/context; migrar cuerpo a lector compartido cuando integrador autorice monolito |
| productos.editar-ficha | `fbCargarProductos`, `abrirFormProducto`, `guardarProducto` en app249 | `fbGuardarProducto(datos,_productoEditorBase)` existente; fotos Firebase Storage | mixed; precio/costo y metadatos, NO usar pf-stock como escritor físico |
| proveedores.consultar-disponibilidad | app249 providersFor/origenProveedor/precio proveedor + maestros proveedores | ninguno | firebase/local; stock proveedor es disponibilidad externa, NO general |
| proveedores.actualizar-cotizacion | `actualizarProveedoresDesdeFicha` / cotizador | proveedor/cotización canónicos, según servicio y SDK actuales | mixed/external/server; preservar scraper/proxy/cotizar-lote y permisos; no trasladar secretos al navegador |
| catalogo.consultar-stock-interno | catálogo interno app249 con stockOperativoProducto | ninguno | firebase/local; sólo si actor tiene fuente interna autorizada; selector veloz permanece |
| catalogo.publicar-proyeccion | public-catalog-share.js `project`, `syncProduct`, `share` | sv_catalogo_publico + sv_catalogo_publico_index SDK multipath | firebase; proyección pública explícita NO expone inventario interno ni reserva |
| catalogo.seleccionar-productos | catalog-cart-review.js / selector clásico actual | sólo borrador/formulario, operación final aparte | local; conserva fotos/PVP/cantidad; selección no mueve stock |
| kits.consultar-disponible | app249 cálculo de componentes/calcularStockDisponibleKit | ninguno | local; Money exacta por SKU; desconocido no es0; no nuevo algoritmo/caché |
| kits.guardar | app249 guardarKit, KITS_DATA | sisventas/kits update/push/remove actuales | firebase; metadatos/componentes, físico0; no recostear filas previas |
| productos.consultar-stock-oficina | office-stock-host/office-stock/office-stock-adapter list/detail | ninguno | server; /stock-oficina/listar,detalle; página/cursor50; raw scope stockoficina pendiente canonicalización por dueño de permisos |
| productos.ajustar-stock-oficina | office-stock-adapter.save / OfficeStockAdjustment | /stock-oficina/ajustar con LaborWriteRecovery | server; sesión, permiso stock.ajustar, expectedHash y ACK; NO sustituido por update incondicional |
| productos.consultar-procedencia-stock | office-stock-adapter.provenance/history | ninguno | mixed; historial server + costoReferenciaStock y orden puntual SDK bajo permisos; no atribuye todas las unidades a esa compra |
| productos.registrar-recuento | inventory-count.js / inventory-count-model.v1 | SVGuardedWrites.restTransaction inventario_operativo/$key | firebase; HOY todavía usa expectedReserved/reservado y ajustesConteo: bloqueador de alineación v4, no activar conversión tácita |
| distribuidora.editar-producto | distribuidora-access.js detalle/editor | sisventas/productos + sv_distribuidora_auditoria multipath | firebase; sv_distribuidora_permisos y sv_catalogo_proveedores; conserva alcance de Distribuidora, no stock físico |
| distribuidora.consultar-listas | distribuidora-sales-balance.js + exterior-user-lists.js | listas propias por módulo existente | firebase; SVUserDirectory + sv_listas_paraguay/$uid + tipoCambio; selección/PVP/ganancia != general |
| distribuidora.emitir-comprobante | distributor-documents.js request / impresión / garantía | /distribuidora/comprobantes GET/POST | server; autenticación, DTO cerrado, cotización y garantía capturadas; emisión NO mueve stock ni registra Caja |

Las filas son inventario estático observado, NO certificación de escritura acoplada ni todos los endpoints de la aplicación. El registro central resolverá IDs finales y permisos; este paquete no lo duplica.

## Hallazgos que impiden declarar integración completa

1. Oficina render/load filtra por general>0 OR reservado>0; hay que portar después al lector común y conservar indicación de página parcial. Este paquete no la parchea porque aún no se monta el lector nuevo/index.
2. Recuento conserva contrato esperado de reserva y no compone revisión física/resumen nuevo; requiere dueño de writer antes de activarlo en saldo único. OfficeStockAdjustment también conserva registro técnico ajustesConteo; no es decisión de este lector crear/quitar historial.
3. stockoficina es página/permiso runtime pero no módulo en permission-index.modules base99bb. La reconciliación pertenece al registro/permisos central; ningún alias aquí concede acceso.
4. Catálogo público/Distribuidora sin permiso físico: denied, sin cargar inventario para completar UI. Sus DTOs de precio/external disponibilidad no son saldo físico.
5. Faltan montaje único en startup y migración de consumidores; por instrucción no se modifica monolito, index ni SW. No claim de todos los consumidores ya conectados. No cambio de escritores, servidor privilegiado, integraciones externas, datos o permisos.

Validación nueva: tests de parser+facades+Money+Operational summary genuinos con datos ficticios; CommonJS y UMD. No Chrome, Rules, emulador, migración ni producción. Fuentes/pins en manifiesto privado de entrega.
