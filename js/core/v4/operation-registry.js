(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVOperationRegistryV4=api;
})(globalThis,function(){
 'use strict';
 const transports=['firebase','server','external','local','mixed'];
 const valid=s=>typeof s==='string'&&s.length>0&&s.trim()===s;
 function strings(values){
  if(!Array.isArray(values)||!values.length||!Array.from(values).every(valid)||new Set(values).size!==values.length)
   throw TypeError('Fuentes o dependencias incompletas o duplicadas');
  return Object.freeze([...values]);
 }
 function create(entries){
  if(!Array.isArray(entries))throw TypeError('Se requiere una lista');
  const index=new Map();
  for(const {id,module,reader,writer,dependencies,transport,status,sources} of entries){
   if(!valid(id)||!/^([a-z][a-z0-9]*)\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)||module!==id.split('.')[0]||
      !transports.includes(transport)||!['mapped','pending'].includes(status)||
      ![reader,writer].every(v=>v===null||valid(v))||(status==='mapped'&&!reader&&!writer))
    throw TypeError('Descriptor inválido '+String(id));
   if(index.has(id))throw Error('Operación duplicada '+id);
   index.set(id,Object.freeze({id,module,reader,writer,dependencies:strings(dependencies),transport,status,sources:strings(sources)}));
  }
  const all=Object.freeze([...index.values()]);
  const get=id=>index.get(id)??null;
  function requireOperation(id){const op=get(id);if(!op)throw RangeError('Operación desconocida');return op;}
  function list(module){return module===undefined?all:Object.freeze(all.filter(op=>op.module===module));}
  return Object.freeze({get,requireOperation,list});
 }
 const app='js/app.v4.0.0.js',finance='js/core/financial-commands.js',orders='js/modules/purchase-orders.js',
  commercial='js/core/purchase-commercial.js',lifecycle='js/modules/ot-lifecycle.js',custody='js/modules/ot-material-custody.js',
  projects='js/modules/projects.js',claims='js/core/claim-document-adapter.v1.js',bonus='js/core/bonus-payment.v1.js';
 const rows=[];
 function group(module,reader,deps,sources,operations){
  for(const [action,transport,writer=null,status='mapped'] of operations){
   rows.push({module,id:module+'.'+action,reader,writer,dependencies:deps.split(' '),sources,transport,status});
  }
 }
 function screen(module,reader,deps,writes={},file=app,readVia=null){
  group(module,reader,deps,[file],[['consultar',readVia||(reader.startsWith('fbCargar')?'firebase':reader.startsWith('render')||reader.includes('Render')?'local':'mixed'),null,reader.startsWith('fbCargar')||reader.startsWith('render')||reader.includes('Render')?'mapped':'pending'],
   ...Object.entries(writes).map(([action,spec])=>{
    const [writer,transport]=Array.isArray(spec)?spec:[spec,'mixed'];
    return [action,transport,writer,'pending'];
   })]);
 }
 screen('dashboard','renderKPIsDashboard','ventas pagos ordenesTrabajo');
 screen('asistente','renderProductosAsistente','productos categorias');
 screen('presupuesto','fbCargarPresupuestos','presupuestos productos clientes',{guardar:'pptoPersistirGuardar',eliminar:'pptoPersistirEliminar'});
 group('proyectos','load','/proyectos',[projects],[['consultar','server'],['modificar','server','mutate'],['subir-foto','server','uploadPhoto']]);
 screen('venta','fbCargarVentas','ventas clientes productos',{guardar:'ventasPagosPersistirGuardarVenta'});
 screen('detalle','renderDetalleVenta','ventas pagos',{comision:'guardarComisionManualVenta'});
 screen('cobranzas','fbCargarPagos','pagos ventas');
 screen('cuentacorriente','renderTablaCuentaCorriente','clientes ventas pagos',{'guardar-pago':['_ccGuardarPagoAcotado','server']});
 screen('ordentrabajo','fbCargarOTs','ordenesTrabajo productos',{guardar:'otPersistirGuardar',checklist:['otGuardarChecklistDirecto','firebase'],firma:'firmaGuardarEnOT','firma-tecnico':'firmaTecnicoGuardarEnOT'});
 screen('clientes','fbCargarClientes','clientes',{guardar:'fbGuardarCliente'});
 // Dependencias de la decisión completa. No son permisos ni lecturas exigidas al navegador.
 group('clientes','fbCargarClientes','clientes clientes_unificados clientes_unificados_indice ventas presupuestos ordenes_trabajo ordenesTrabajo pagos cuentas paginas relaciones comprobante',[app],[['eliminar','mixed','eliminarCliente','pending']]);
 screen('productos','fbCargarProductos','productos inventario_operativo',{guardar:['productoPersistirGuardar','firebase'],eliminar:['eliminarProductoPorId','firebase']});
 screen('catalogo','renderCatalogo','productos categorias');
 screen('kits','cargarKits','kits productos',{guardar:['guardarKit','firebase'],eliminar:['eliminarKit','firebase']},app,'firebase');
 screen('actualizadorprecios','renderModuloActualizadorPrecios','productos proveedores',{'guardar-url':['guardarUrlDesdeRevisionPrecios','firebase']});
 screen('empleados','fbCargarEmpleados','empleados haberes',{eliminar:'eliminarEmpleado'});
 screen('vacaciones','fbCargarVacaciones','vacaciones empleados',{guardar:['guardarPeriodoVac','firebase']});
 screen('usuarios','fbCargarUsuarios','usuarios',{guardar:'guardarUsuarioConAccesoChat'});
 screen('reportes','renderReportes','ventas pagos');
 screen('estadisticas','renderEstadisticas','ventas');
 screen('gastos','fbCargarGastos','gastos',{'guardar-completo':'_guardarGastoCompletoAtomico',eliminar:'_eliminarGastoAtomico',pagar:['confirmarPagoGasto','server'],reembolsar:[null,'server'],'corregir-pago':['guardarEdicionPagoGasto','server']});
 screen('comisiones','renderModuloComisiones','ventas pagos config/comisionesEmpleados');
 screen('caja','fbCargarCaja','caja',{guardar:['_cajaGuardarIntento','firebase']});
 screen('ctaemp','cargarCtaEmp','empleados haberes',{guardar:'_guardarMovimientoEmpleado',eliminar:'eliminarMovEmp'},app,'firebase');
 screen('rentabilidad','renderRentabilidadDashboard','ventas gastos');
 screen('tablero','renderTablero','ordenesTrabajo');
 screen('tesoreria','renderTesoreria','pagos gastos caja');
 screen('proveedores','fbCargarProveedores','proveedores',{guardar:['proveedorPersistirGuardar','firebase'],eliminar:['proveedorPersistirEliminar','firebase']});
 screen('balancecompra','renderBalanceCompra','listas_materiales ordenes');
 screen('ordenes','fbCargarOrdenes','ordenes proveedores');
 screen('creditofiscal','cfRenderTodo','comprobantesCompra',{'eliminar-periodo':'cfEliminarPeriodo'});
 screen('facturas','fvRenderTodo','comprobantesVenta',{'eliminar-periodo':'fvEliminarPeriodo'});
 group('facturas','svAfCargar','ARCA comprobantesVenta',[app],[['factura-externa','mixed','guardarFacturaExterna','pending'],['emitir','external','confirmarEmisionFactura'],['probar-arca','external','svConexionEmisor']]);
 screen('garantias','fbCargarGarantias','garantias',{guardar:['guardarGarantia','firebase']});
 screen('soporte','spRenderLista','reclamos',{crear:'spGuardarNuevo',vincular:'_guardarVinculoReclamoExistente','cerrar-visita':'spCerrarReclamoRespetandoVenta'});
 screen('remitos','fbCargarRemitos','remitos',{guardar:'guardarRemito'});
 screen('agenda','fbCargarAgenda','agenda',{guardar:'agGuardarEvento',reprogramar:['agGuardarReprogramacion','firebase'],eliminar:'agEliminarEvento'});
 screen('servicios','fbCargarServicios','servicios',{guardar:['guardarServicio','firebase']});
 screen('informes','fbCargarInformes','informes',{guardar:['guardarInforme','firebase']});
 screen('equipos','fbCargarEquipos','equipos',{guardar:'guardarEquipo'});
 screen('relevamientos','render','relevamientos',{guardar:['save','firebase']},'js/modules/surveys.js');
 screen('notificaciones','obtenerNotificacionesSisVentas','notificaciones_estado notif_leidas');
 group('distribuidora','request','/distribuidora/comprobantes',['js/modules/distributor-documents.js'],[['consultar','server'],['emitir-comprobante','server','request']]);
 screen('configuracion','cargarConfigGeneral','config',{guardar:['guardarPreferenciasSistema','firebase'],roles:['guardarPermisosRoles','firebase']},app,'firebase');
 for(const m of ['procesos','tareas'])group(m,null,m,['js/core/domain-read-policy.js'],[['consultar',m==='procesos'?'firebase':'local',null,'pending']]);
 group('sesion','obtenerContextoSesionSisVentas','FirebaseAuth permisos',[app],[['iniciar','mixed','doLogin'],['cerrar','mixed','doLogout']]);
 group('productos','stockOperativoProducto','inventario_operativo',[app],[['consultar-stock','local',null,'pending']]);
 group('productos','fbCargarProductos','productos',[app],[['editar-ficha','firebase','fbGuardarProducto','pending']]);
 group('proveedores','origenProveedorProducto','proveedores productos',[app],[['consultar-disponibilidad','local'],['actualizar-cotizacion','mixed','actualizarProveedoresDesdeFicha','pending']]);
 group('catalogo','stockOperativoProducto','inventario_operativo',[app],[['consultar-stock-interno','local',null,'pending']]);
 group('kits','calcularStockDisponibleKit','productos inventario_operativo kits',[app],[['consultar-disponible','local',null,'pending']]);
 feature('catalogo','modules/catalog-cart-review','render','productos','local',{'seleccionar-productos':'action'});
 feature('productos','modules/office-stock-adapter','list','stockoficina inventario_operativo','server',{'consultar-stock-oficina':null,'ajustar-stock-oficina':'save'});
 feature('productos','modules/office-stock-adapter','provenance','stockoficina ordenes','mixed',{'consultar-procedencia-stock':null});
 group('productos','open','stockoficina inventario_operativo',['js/modules/inventory-count.js','js/core/guarded-writes.js'],[['registrar-recuento','firebase','restTransaction','pending']]);
 feature('distribuidora','modules/distribuidora-access','detail','productos sv_distribuidora','firebase',{'editar-producto':'saveProduct'});
 feature('distribuidora','modules/distribuidora-sales-balance','render','listas_materiales','firebase',{'consultar-listas':null});
 group('venta','fbCargarVentas','ventas /comerciales/ventas/eliminacion/preparar',[app,finance],[['preparar-eliminacion','server','prepareSaleDeletion'],['eliminar','server','deleteSale']]);
 group('cobranzas','fbCargarPagos','pagos ventas /cobranzas/operacion',[app,finance],[['registrar','server','register'],['anular','server','annul']]);
 group('gastos','fbCargarGastos','gastos empleados',[app,finance],[['crear-administrativo','server','createExpense'],['editar-administrativo','server','editExpense']]);
 group('empleados','fbCargarGastos','gastos empleados',[app,bonus],[['pagar-bonificacion','mixed','pay'],['ajustar-bonificacion','mixed','adjust']]);
 group('ordentrabajo','prepare','ordenesTrabajo inventario_operativo stockFlow',[lifecycle,custody,'js/core/stock-clean-ot-session.v1.js'],
  ['delivery','custody','return'].map(kind=>[kind,'mixed','save']));
 group('ordentrabajo','prepare','/ot/ciclo/disponible /ot/ciclo',[app,lifecycle],[['close','server','save']]);
 group('ordentrabajo','prepareOTDelete','ordenesTrabajo ventas /operaciones/ot',[finance],[['archivar','server','deletePreparedOT']]);
 group('ordentrabajo','fbCargarOTs','ordenesTrabajo ventas /operaciones/ot',[app,finance],[['crear-desde-venta','server','createOTFromSale'],['conservar-vinculo','server','relinkDuplicateOT'],['corregir-producto','server','correctOTProduct']]);
 group('soporte','spLeerReclamoParaDesvincular','reclamos ventas ordenesTrabajo',[app,finance],[['desvincular','server','detachClaimChild'],['eliminar','server','deleteClaim']]);
 group('soporte','prepare','reclamos listados_resumen compareAndUpdate',[claims],['note','diagnose','remote-close'].map(kind=>[kind,'mixed','commit','pending']));
 group('soporte','prepare','reclamos readDerived compareWithCoverage',[claims,finance],[['close-unresolved','mixed','commit','pending']]);
 group('ordenes','detail','ordenes compras_resumen',[orders,commercial],['manual-order','edit-order','order-status','order-reconcile','recover-journal'].map(kind=>[kind,'mixed','commercialRun','pending']));
 group('ordenes','prepare','ordenes ventas inventario_operativo compras_resumen compareAndUpdate',[orders,'js/core/purchase-order-receipt-session.v1.js','js/core/purchase-order-receipt-adapter.v1.js'],[['receipt','mixed','commit','pending']]);
 group('ordenes','detail','ordenes /compras/ordenes',[orders,finance],[['order-delete','mixed','deleteOrder'],['order-cancel-received','mixed','cancelOrder']]);
 group('balancecompra','detail','listas_materiales ventas ordenes',[orders,commercial],['save-materials','confirm','close-purchase','discard-preparation','joint-split','materialize-split','recover-journal'].map(kind=>[kind,'mixed','commercialRun','pending']));
 group('balancecompra','captureExteriorDraft','listas_materiales ordenes',[orders],['save-draft','discard-draft','close-exterior-purchase'].map(kind=>[kind,kind==='close-exterior-purchase'?'mixed':'firebase','runExteriorDirect','pending']));
 group('balancecompra','plan','listas_materiales compras_resumen ordenes Graph',[orders,'js/core/purchase-exterior-ports.v1.js','js/core/purchase-exterior-review.v1.js'],[['cancelar-preparacion','firebase',null,'pending']]);
 group('usuarios','read','FirebaseAuth usuarios',['js/core/user-directory.js'],[['directorio','server']]);
 group('usuarios','adminAllowed','FirebaseAuth usuarios',['js/core/user-access.js'],[['administrar-acceso','server','request']]);
 group('configuracion','decode','dolarHistorico',['js/core/dollar-refresh.v1.js'],[['actualizar-dolar','mixed','refresh','pending']]);
 group('comisiones','snapshotCosts','ventas comisiones_generacion',['js/core/commission-generation.js'],[['generar','server','generate']]);
 group('notificaciones',null,'chat',['js/core/chat-security.js'],[['modificar-chat','server','modify','pending']]);
 group('sesion','pending','FirebaseAuth',['js/core/labor-write-recovery.js'],[['verificar-pendiente','server',null,'pending']]);
 group('soporte','spRenderLista','tickets',[app],[['guardar-ticket','mixed','guardarTicket','pending']]);
 // Separar adaptadores de UI y operaciones de soporte con contratos distintos.
 function feature(module,file,reader,deps,transport,writes){
  group(module,reader,deps,['js/'+file+'.js'],Object.entries(writes).map(([action,writer])=>[action,transport,writer,'pending']));
 }
 feature('notificaciones','core/chat-read-model','listenHeaders','chat','firebase',{'enviar-mensaje':'send','marcar-leido':'markRead','limpiar-chat':'clear'});
 feature('notificaciones','modules/push-notifications','refreshUi','push','mixed',{'preferencias-push':null});
 feature('dashboard','core/dashboard-personal-hours.v1','load','empleados','server',{'horas-personales':null});
 feature('venta','core/sale-writer.v1','prepare','ventas SVGuardedWrites','mixed',{'confirmar-cambios':'commit'});
 feature('venta','core/commercial-ownership','prepare','ventas','server',{'asignar-responsable':'assign'});
 feature('proveedores','core/provider-writes','plan','proveedores','firebase',{'guardar-lote':'batch'});
 group('ordenes','preview','ordenes listas_materiales ventas',['js/core/purchase-order-links.v1.js'],[['desvincular','local',null,'pending']]);
 feature('ordenes','modules/purchase-pdf-import','analyze','PDF','external',{'analizar-pdf':null});
 feature('ordentrabajo','core/labor-writes','prepareOT','ordenesTrabajo','mixed',{'guardar-nota':'writeOTNote'});
 feature('ordentrabajo','core/manual-delivery-writer.v1','capture','inventario_operativo','mixed',{'entrega-manual':'save'});
 feature('catalogo','modules/catalog-promotions-config',null,'productos','firebase',{'promociones':'saveAction'});
 feature('catalogo','modules/public-catalog-share','project','productos','firebase',{'publicar-proyeccion':'syncProduct'});
 feature('catalogo','modules/public-catalog-requests','loadPhotos','productos','firebase',{'solicitudes':null});
 feature('presupuesto','modules/proposal-share','render','presupuestos','server',{'generar-enlace':'generate','revocar-enlace':'revoke'});
 feature('presupuesto','modules/proposal-share-viewer','load','presupuestos','server',{'ver-propuesta':null});
 feature('proyectos','modules/project-presentation-trial','open','proyectos PDF','mixed',{'presentacion':'exportPdf'});
 feature('asistente','modules/ai-dictation','text','audio','external',{'dictado':null});
 feature('asistente','modules/ai-learning',null,'IA','mixed',{'aprendizaje':'teach'});
 feature('productos','modules/product-url-import','leer','proveedores','mixed',{'importar-url':null});
 feature('empleados','modules/payroll-pending-review','readMonth','haberes','firebase',{'revisar-liquidacion':null});
 feature('cuentacorriente','modules/client-account-host.v1','pendingSales','ventas pagos','firebase',{'ventas-pendientes':null});
 feature('sesion','core/session-recovery','diagnoseLocalServer','FirebaseAuth','server',{'diagnostico':null});
 return Object.freeze({...create(rows),create});
});
