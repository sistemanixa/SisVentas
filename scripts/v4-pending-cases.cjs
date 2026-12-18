'use strict';
const registry=require('../js/core/v4/operation-registry');
const groups=[];
const assignment={
 "Arquitectura": [
  "balancecompra",
  "ordenes"
 ],
 "Frontend": [
  "actualizadorprecios",
  "catalogo",
  "distribuidora",
  "kits",
  "productos",
  "proveedores"
 ],
 "Backend": [
  "clientes",
  "creditofiscal",
  "cuentacorriente",
  "detalle",
  "facturas",
  "presupuesto",
  "venta"
 ],
 "QA": [
  "asistente",
  "caja",
  "ctaemp",
  "dashboard",
  "empleados",
  "gastos",
  "informes",
  "proyectos",
  "vacaciones"
 ],
 "Seguridad": [
  "agenda",
  "configuracion",
  "notificaciones",
  "procesos",
  "sesion",
  "tareas",
  "usuarios"
 ],
 "Integración": [
  "equipos",
  "garantias",
  "ordentrabajo",
  "relevamientos",
  "remitos",
  "servicios",
  "soporte"
 ]
};
const ownerByModule=new Map();
for(const [team,modules] of Object.entries(assignment))for(const name of modules){
 if(ownerByModule.has(name))throw Error('Módulo asignado dos veces '+name);
 ownerByModule.set(name,team);
}
function define(owner,module,actions,caseText,priority='P1'){
 groups.push({owner,ids:actions.split(' ').map(x=>module+'.'+x),caseText,priority});
}
const stock=(m,a,t,p)=>define('Inventario',m,a,t,p);
const business=(m,a,t,p)=>define('Comercial',m,a,t,p);
const finance=(m,a,t,p)=>define('Finanzas',m,a,t,p);
const operations=(m,a,t,p)=>define('Operaciones',m,a,t,p);
const identity=(m,a,t,p)=>define('Sesión',m,a,t,p);
const qa=(m,a,t,p)=>define('Navegación',m,a,t,p);
business('presupuesto','guardar eliminar','Editar y borrar desde dos vistas. Rechazar revisión vieja y conservar la venta vinculada y sus importes.','P0');
business('presupuesto','generar-enlace revocar-enlace ver-propuesta','Abrir el enlace compartido antes y después de revocarlo. Comprobar que la vista pública excluye costos internos.');
business('venta','guardar confirmar-cambios','Registrar venta con anticipo, perder respuesta y recargar. Una venta, un cobro, mismos costos y saldo físico sin reserva.','P0');
business('venta','asignar-responsable','Cambiar responsable mientras otro usuario edita. Verificar propietario y proyección sin sobrescribir pagos.');
finance('detalle','comision','Editar comisión sobre venta con pagos parciales y comprobar base, redondeo y total tras recarga.','P0');
finance('cuentacorriente','guardar-pago ventas-pendientes','Dos operadores cobran el mismo saldo. Verificar recibo único, deuda y pendientes sin segundo débito.','P0');
operations('ordentrabajo','guardar checklist guardar-nota','Guardar ficha mientras cambia el checklist. No perder notas, remitos ni custodia. Impedir editar una archivada.');
operations('ordentrabajo','firma firma-tecnico','Guardar ambas firmas con pérdida de respuesta. Verificar pertenencia, visibilidad y recuperación en el documento correcto.');
operations('ordentrabajo','entrega-manual','Dos OT reclaman el último SKU. Confirmar una entrega, saldo y revisión una vez. Rechazar sin parcial y recuperar el mismo remito.','P0');
business('clientes','guardar eliminar','Actualizar y borrar cliente ligado a deuda, venta y OT. Verificar rechazo o vínculos conservados según política.','P0');
stock('productos','guardar editar-ficha eliminar','Cambiar ficha durante una recepción. Preservar saldo y referencias. Impedir borrado que deje un documento huérfano.');
stock('productos','consultar-stock consultar-stock-oficina consultar-procedencia-stock','Comparar rol sólo Productos y rol con Oficina. Diferenciar saldo cero, desconocido y acceso denegado. Verificar procedencia con original.','P0');
stock('productos','ajustar-stock-oficina registrar-recuento','Recuento 7 a 8 con revisión 4. Exigir revisión 5, espejo coincidente y repetición sin cambio. Correr contra entrega y recepción concurrentes.','P0');
stock('productos','importar-url','Proveedor sin respuesta y reintento. Conservar ficha y precio hasta validar origen y moneda.');
stock('kits','consultar consultar-disponible','Componente fraccionario repetido. Sumar por SKU y limitar por el menor disponible. Propagar estado desconocido.');
stock('kits','guardar eliminar','Modificar composición y borrar kit ya vendido. Conservar costos del documento histórico y saldo físico.');
stock('actualizadorprecios','guardar-url','Cambiar URL con otra cotización abierta. Rechazar revisión vieja y conservar moneda y proveedor.');
identity('empleados','eliminar','Empleado con cuenta y haberes. Verificar política de baja, trazabilidad y retiro de vistas activas.','P0');
finance('empleados','revisar-liquidacion','Abrir un período con adelantos y liquidación previa. No duplicar haberes ni exponer datos sin permiso.');
operations('vacaciones','guardar','Registrar licencia solapada y volver a validar la reprogramación de OT con técnico afectado.');
identity('usuarios','guardar','Editar rol con otra sesión activa. Invalidar permisos anteriores, conservar acceso administrativo autorizado y probar denegación.','P0');
finance('gastos','guardar-completo eliminar','Alta y baja con adjunto y adelanto vinculado. Exigir consistencia de gasto, caja y cuenta de empleado.','P0');
finance('gastos','pagar reembolsar corregir-pago','Perder acuse de pago, corregir importe y reembolsar. Confirmar un movimiento por intención, mismo recibo y saldo neto.','P0');
finance('caja','guardar','Registrar movimiento mientras cambia el saldo. Reabrir y conciliar caja por moneda y fecha.','P0');
finance('ctaemp','consultar guardar eliminar','Crear y revertir adelanto desde gasto y cuenta. Ambas vistas deben coincidir al recargar.','P0');
stock('proveedores','guardar eliminar guardar-lote','Edición simultánea por lote y ficha. No perder referencias históricas ni precios del proveedor no editado.');
stock('proveedores','actualizar-cotizacion','Validar cotizador externo indisponible, moneda, antigüedad y conservación del último valor confirmado.');
finance('creditofiscal','eliminar-periodo','Eliminar período con comprobantes vinculados. Comprobar política de cierre y saldo fiscal sin huérfanos.','P0');
finance('facturas','eliminar-periodo factura-externa','Simular acuse fiscal perdido y conciliación del período. Nunca repetir emisión ni perder numeración o adjunto.','P0');
operations('garantias','guardar','Alta con serie y venta existentes. Verificar plazo y vínculo sin duplicar cobertura.');
operations('soporte','crear vincular guardar-ticket','Abrir reclamo con evidencia, enlazar venta y OT. Rechazar propietario distinto y conservar archivos y cantidades.');
operations('soporte','cerrar-visita close-unresolved','Cambiar relación inversa o adicional durante el cierre. Exigir validación conjunta, cobros intactos y rechazo atómico.','P0');
operations('soporte','note diagnose remote-close','Dos notas concurrentes y diagnóstico. Recuperar el mismo cierre remoto sin perder historial ni tocar inventario.');
operations('remitos','guardar','Reabrir remito de OT archivada y reintentar confirmación. Conservar custodia sin nueva salida.','P0');
operations('agenda','guardar','Perder acuse tras alta y recargar. Rechazar huella diferente y confirmar la misma clave sin segundo envío.','P0');
operations('agenda','reprogramar','Modificar técnico entre apertura y guardado, verificar vacaciones y solapamientos. Sólo persistir horario válido.');
operations('agenda','eliminar','Comprobar cancelación, eliminación autorizada y denegación real de la ruta anterior sin asumir permiso de alta.');
operations('servicios','guardar','Abrir por navegación normal, cambiar servicio y verificar que no se descuente un SKU físico.');
operations('informes','guardar','Guardar con adjunto, cerrar vista durante envío y verificar recuperación por documento.');
operations('equipos','guardar','Confirmar serie, cliente y OT. Rechazar equipo duplicado y conservar historial.');
operations('relevamientos','guardar','Interrumpir guardado con fotos, volver a abrir y comprobar versión de formulario y adjuntos.');
identity('notificaciones','consultar modificar-chat enviar-mensaje marcar-leido limpiar-chat','Cambiar cuenta durante un envío. Verificar aislamiento de conversación, lectura y alcance del borrado.');
identity('notificaciones','preferencias-push','Revocar notificaciones y cambiar cuenta. Verificar que no se entregue contenido al usuario anterior.');
identity('configuracion','consultar guardar roles','Editar roles con permisos de Oficina marcados y desmarcados. Probar visibilidad y servicio coherentes tras cambio de sesión.','P0');
finance('configuracion','actualizar-dolar','Fallar el servicio externo y conservar último cambio confirmado con fecha de origen.');
qa('procesos','consultar','Localizar entrada, dueño y lector efectivos o documentar retiro. El dominio por sí solo no acredita pantalla.');
qa('tareas','consultar','Identificar si opera como función embebida. Verificar acceso por rol antes de cerrar cobertura.');
stock('catalogo','consultar-stock-interno seleccionar-productos','Comparar selector, carrito y ficha con saldo 0 y desconocido. Seleccionar no modifica el saldo.');
stock('catalogo','promociones publicar-proyeccion solicitudes','Publicar y retirar oferta, procesar solicitud una vez. Verificar vista pública sin costos ni inventario interno.');
stock('distribuidora','editar-producto consultar-listas','Abrir portal virtual con dos usuarios. Edición autorizada sólo sobre listas propias y sin pérdida del catálogo.');
operations('ordenes','manual-order edit-order order-status desvincular','Alta manual, edición, envío, desvinculación y cancelación con recepción simultánea. Rechazar revisión obsoleta.','P0');
operations('ordenes','receipt order-reconcile recover-journal','Recibir dos líneas del mismo SKU vinculadas a venta. Una revisión, misma evidencia tras recarga y conciliación sin segundo ingreso.','P0');
operations('ordenes','analizar-pdf','Importar archivo incompleto y repetido. Verificar vista previa, validación humana y ausencia de alta automática.');
operations('balancecompra','save-materials confirm close-purchase','Confirmar lista y cerrar con recepciones parciales. Conciliar costo, divisa y pendiente comercial sin reservar saldo.','P0');
operations('balancecompra','discard-preparation joint-split materialize-split recover-journal','Separar lista conjunta, interrumpir y recuperar. Una sola pertenencia por línea y costos intactos.','P0');
operations('balancecompra','save-draft discard-draft close-exterior-purchase','Cerrar desde borrador vigente y repetir cierre tras acuse perdido. Verificar documentos, precios y una sola recepción física.','P0');
operations('balancecompra','cancelar-preparacion','Crear orden entre verificación y cancelación. Rechazar sin modificar padre o hijas. El plan de revisión por sí solo no confirma.','P0');
identity('sesion','verificar-pendiente diagnostico','Cambiar usuario y base con operación pendiente. No resolver bajo otro actor ni reenviar ante error de red.','P0');
finance('dashboard','horas-personales','Comparar mes y empleado con la fuente laboral y retirar datos al cambiar usuario.');
business('proyectos','presentacion','Exportar proyecto con presupuesto revisado. Comprobar permisos de adjuntos y versión de salida.');
qa('asistente','dictado aprendizaje','Denegar micrófono o interrumpir servicio externo. No enviar duplicados ni mezclar usuarios.');
function build(entries=registry.list()){
 const pending=entries.filter(o=>o.status==='pending'),left=new Map(pending.map(o=>[o.id,o]));
 const result=groups.map((g,i)=>{
  const operations=g.ids.map(id=>{
   const o=left.get(id);if(!o)throw Error('Repetida o fuera de estado pendiente '+id);
   left.delete(id);return o;
  });
  const team=ownerByModule.get(operations[0].module);
  if(!team||operations.some(o=>ownerByModule.get(o.module)!==team))throw Error('Caso sin equipo único '+g.ids);
  return {...g,team,caseId:'V4-'+String(i+1).padStart(2,'0'),operations};
 });
 if(left.size)throw Error('Sin caso '+[...left.keys()].join(', '));
 return result;
}
module.exports={build};
if(require.main===module){
 const cases=build(),p0=cases.filter(c=>c.priority==='P0');
 const summary=Object.keys(assignment).map(team=>{const rows=cases.filter(c=>c.team===team);return '|'+[team,rows.length,rows.flatMap(c=>c.ids).length,rows.filter(c=>c.priority==='P0').flatMap(c=>c.ids).length].join('|')+'|';});
 const lines=['# Casos de aceptación pendientes de SisVentas v4','',
 'El registro compartido conserva '+cases.flatMap(c=>c.ids).length+' entradas pendientes. Se agrupan en '+cases.length+' casos. Los '+p0.length+' casos P0 reúnen '+p0.flatMap(c=>c.ids).length+' entradas con riesgo económico, de stock, identidad o confirmación. Las prioridades son una propuesta de Arquitectura. P1 también requiere resolución antes de la publicación conjunta.','',
 'Los estados del registro no constituyen resultados de prueba. Cada caso necesita evidencia y versión. Un caso sin evidencia no demuestra un defecto. Los nombres de funciones, fuentes y dependencias se consultan por ID en V4_OPERATION_MAP.md.','',
 '## Responsables por operación','','|Equipo|Casos|Operaciones|Operaciones P0|','|---|---:|---:|---:|',...summary,'','## Pruebas por caso','','|Caso|Prioridad|Frente|Operaciones|Verificación pendiente|Equipo|','|---|---|---|---|---|---|'];
 for(const c of [...cases].sort((a,b)=>a.priority.localeCompare(b.priority)))lines.push('|'+[c.caseId,c.priority,c.owner,c.ids.join(', '),c.caseText,c.team].join('|')+'|');
 require('node:fs').writeFileSync(require('node:path').join(__dirname,'../docs/V4_PENDING_CASES.md'),lines.join('\n')+'\n');
}
