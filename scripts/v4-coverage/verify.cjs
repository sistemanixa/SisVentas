'use strict'
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
const root=p.resolve(process.argv[2]||'.'),out=p.resolve(process.argv[3]||'result'),reg='js/core/v4/operation-registry.js',api='cotizador/index.js'
const classes=require('./classes.json')
const list=require(p.join(root,reg)).list()
const texts=new Map()
function read(f){if(!texts.has(f))texts.set(f,fs.readFileSync(p.join(root,f),'utf8').replaceAll('\r\n','\n'));return texts.get(f)}
function where(f,s){const t=read(f),i=t.indexOf(s);assert(i>=0,f+' '+s);return f+':'+t.slice(0,i).split('\n').length}
function csv(name,rows){assert(!/(\b[A-Z]:[\\/]|\.private\b)/i.test(JSON.stringify(rows)));fs.writeFileSync(p.join(out,name+'.csv'),'\ufeff'+rows.map(r=>r.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\n')+'\n')}
const decisions=`
dashboard|E|/laboral/horas-propias /commercial/dashboard/presupuestos/actividad-v2 /commercial/dashboard/presupuestos/avisos|Separar horas propias y actividad de presupuestos de los KPI locales. Mantener alcance por actor.
asistente|E|/learn /transcribe|Enviar sólo por acción explícita. Proveedor de voz y aprendizaje con credenciales fuera del cliente.
presupuesto|D|/comerciales/presupuestos /api/proposal-shares|Identidad coordinada condiciona el escritor. Propuestas públicas requieren expiración y revocación. Revalidar concurrentes.
proyectos|E|/proyectos /proyectos/fotos /presupuestos/presentacion-proyecto|Mantener directorio, almacenamiento y exportación con autoridad por proyecto.
venta|D|/laboral/capacidades /laboral/operacion /comerciales/ventas/eliminacion/impacto /comerciales/ventas/eliminar /laboral/escritura|Impacto, respaldo, vínculos vigentes, actualización indivisible y recibo. No sustituir por borrado de ficha.
detalle|D|/laboral/escritura|El detalle se presenta en pantalla. Comisión manual cruza empleado, gasto y venta.
cobranzas|D|/cobranzas/operacion|Probar saldo final concurrente, anulación y comprobante sin duplicar comisión.
cuentacorriente|D|/cuentas/extracto /cuentas/preparar /cuentas/comprobante /cobranzas/operacion|Separar listado de extracto, evidencia y pago. Mantener saldo y vigencia entre páginas.
ordentrabajo|D|/ot/ciclo /operaciones/ot/eliminar /laboral/escritura|Entrega, custodia y retorno directos sólo con puente instalado antes del envío. Cierre comercial por servicio. Resolver sin cambiar de vía.
clientes|D|/clientes/historial /laboral/escritura|Historial filtrado y baja de sede coordinada. Eliminación definitiva exige proveedor condicional SVLegacyClientDeleteV4. Sin proveedor debe bloquearse.
productos|E|/stock-oficina/listar /stock-oficina/detalle /stock-oficina/historial /stock-oficina/ajustar /cotizar|Mantener procedencia, ajuste de Oficina y extracción externa. El recuento directo es independiente.
catalogo|B|-|Distinguir selección local y publicación Firebase. No distribuir datos privados de la ficha.
kits|B|-|Disponibilidad local sobre componentes vigentes. Revalidar al guardar.
actualizadorprecios|B|-|Guardar URL es distinto de consultar al proveedor. Cotización se cuenta en Proveedores.
empleados|D|/laboral/directorio /laboral/bonificaciones/pagar /laboral/gastos/corregir-pago|Mantener alcance del directorio e integridad del movimiento y gasto.
vacaciones|B|-|No reemplazar control de sesión o solapamiento. Disponibilidad al reprogramar corresponde a Agenda.
usuarios|E|/usuarios/directorio /usuarios/administracion /usuarios/acceso/estado|Directorio y administración requieren autoridad y revocación verificadas.
reportes|B|-|Presentar sólo proyecciones vigentes. Ocultar resultados durante actualización.
estadisticas|B|-|Mismo criterio de publicación. Agregar localmente sobre datos autorizados.
gastos|D|/laboral/escritura /laboral/gastos/pagar /laboral/gastos/reembolsar|Conservar operación financiera única y correlación del pago.
comisiones|D|/comisiones/generacion/generar /internal/commission-event|Generación por evento o solicitud. Validar terminal antes de repetir.
caja|B|-|Transacción por día, identidad y marcador persistente. Comprobar cierre concurrente.
ctaemp|D|/laboral/escritura|Cuenta y gasto deben conciliarse en un solo compromiso.
rentabilidad|B|-|Reusar sólo cobertura comparable y publicada. Invalidar al cambiar sesión.
tablero|A|-|Presentación de datos disponibles. No atribuirle la carga de origen.
tesoreria|A|-|Lectura agregada. Cierre y movimientos pertenecen a Caja.
proveedores|E|/compras/proveedores /cotizar|Preservar alcance de compra y consulta de proveedor externo. Edición directa separada.
balancecompra|C|/internal/purchase-commercial-approval-event /internal/purchase-commercial-projection-event /internal/purchase-projection-event|Borrador directo. Confirmación y cierre dependen de pruebas y proyecciones. Separar compra retirada como acción.
ordenes|C|/purchase-import /internal/purchase-commercial-approval-event /internal/purchase-commercial-projection-event /compras/ordenes/eliminar|Recepción aprobada con opt-in, anulación requiere proveedor. Mantener origen y comprobante. PDF requiere importador independiente.
creditofiscal|B|-|El período fiscal requiere permisos vigentes. No confundir con emitir.
facturas|E|emitirFactura testTFApp|Emisión y conciliación por proveedor fiscal con número y CAE. Nunca reenviar ante resultado incierto.
garantias|B|-|Conservar revisión y vinculación. No trasladar a garantía la escritura del reclamo.
soporte|D|/laboral/escritura /comerciales/reclamos/eliminar|Las escrituras interceptadas coordinan los vínculos con OT y venta.
remitos|D|/laboral/escritura|Comparación y recuperación del manual. El remito físico integrado a entrega no se vuelve a escribir.
agenda|D|/laboral/escritura /laboral/disponibilidad|Confirmar disponibilidad vigente y evitar conflicto entre técnicos.
servicios|B|-|Registro simple. Revalidar identidad antes de persistir.
informes|B|-|Conservar evidencia adjunta y ficha vigente. Distinguir del módulo Reportes.
equipos|D|/laboral/escritura|Garantizar serie única e identidad al recuperar alta.
relevamientos|B|-|Validar dueño y revisión del documento.
notificaciones|D|/chat/mensaje configuracionPush|Modificación protegida y suscripción push separadas. Lectura y marcas no son otro comando.
distribuidora|E|/distribuidora/comprobantes|Alcance por usuario y emisión de comprobante. No exponer credenciales.
configuracion|E|https://dolarapi.com/v1/dolares|Cotización externa y coordinación de actualización. Evitar consultas simultáneas.
procesos|B|-|Progreso embebido de cotizador por jobId. Sin otra pantalla ni nueva solicitud de cotización.
tareas|P|-|Sólo política de acceso. Agenda y necesidades de proyecto no son un lector de Tareas.
sesion|E|/usuarios/acceso/estado /laboral/operacion|Separar Auth, comprobación de acceso y resolución por ID. El diagnóstico local no concede acceso.
`.trim().split('\n').map(x=>x.split('|'))
fs.mkdirSync(out,{recursive:true})
const base='cbd070e819bc4a46eaa9474ab0a55bbbccb1eafb',app='js/app.v4.0.0.js',core='js/core/',v4=core+'v4/',mod='js/modules/'
const owner={}
for(const [lead,modules] of Object.entries({
 'Comercial':'venta presupuesto detalle proyectos distribuidora',
 'Finanzas':'cobranzas cuentacorriente caja tesoreria comisiones gastos creditofiscal facturas',
 'Operaciones':'ordentrabajo agenda remitos servicios equipos garantias soporte relevamientos',
 'Compras':'proveedores ordenes balancecompra',
 'Catálogo y stock':'productos catalogo kits actualizadorprecios',
 'Personal':'empleados vacaciones ctaemp',
 'Identidad y acceso':'usuarios sesion configuracion',
 'Clientes':'clientes',
 'Analítica':'reportes estadisticas tablero dashboard informes rentabilidad',
 'Integración':'asistente notificaciones procesos tareas'
}))for(const m of modules.split(' ')){assert(!owner[m]);owner[m]=lead}
const unique=(xs,label)=>assert.equal(new Set(xs).size,xs.length,'duplicado '+label)
unique(list.map(r=>r.id),'ID');unique(decisions.map(r=>r[0]),'grupo')
assert.equal(list.length,183);assert.equal(decisions.length,45)
assert.deepEqual(Object.keys(owner).sort(),decisions.map(r=>r[0]).sort())
assert.deepEqual(Object.keys(classes).sort(),list.map(r=>r.id).sort())
const old=read('docs/V4_OPERACIONES_SERVIDOR.md').split('\n').filter(l=>/^\| \d+ /.test(l)).map(l=>l.split('|').map(s=>s.trim()))
const history=new Map(old.map(r=>[r[2].replaceAll(String.fromCharCode(96),''),r]))
assert.equal(history.size,183);assert.deepEqual([...history.keys()].sort(),Object.keys(classes).sort())
const loaded=new Set([...read('index.html').matchAll(/<script[^>]*\bsrc=["'](?:\.\/)?(js\/[^"'?]+\.js)/gi)].map(x=>x[1]))
const proof=(f,s)=>where(f,s)+(f.startsWith('js/')&&!loaded.has(f)?' (sin inclusión directa en HTML)':'')
const pin={
 'procesos.consultar':[app,'sisventas/procesos/cotizador/'],
 'tareas.consultar':[core+'domain-read-policy.js','tareas:'],
 'clientes.eliminar':[app,'var port=window.SVLegacyClientDeleteV4'],
 'ordenes.receipt':[v4+'receipt-bootstrap.js','createReceipt('],
 'ordenes.order-cancel-received':[v4+'receipt-transport.js',"action==='annul'"],
 'ordenes.analizar-pdf':[mod+'purchase-pdf-import.js','/purchase-import'],
 'productos.registrar-recuento':[core+'operational-writes.js','function recountTracked('],
 'agenda.guardar':[v4+'agenda-controller.js','await journal.begin'],
 'agenda.eliminar':[v4+'agenda-controller.js','removeRecord('],
 'equipos.guardar':[v4+'equipment-create-session.js','createEquipment('],
 'sesion.diagnostico':[core+'session-recovery.js','__sv_local_probe__'],
 'venta.eliminar':[core+'financial-commands.js','/comerciales/ventas/eliminar'],
 'venta.preparar-eliminacion':[core+'financial-commands.js','/comerciales/ventas/eliminacion/impacto']
}
const rest={},put=(ids,desc,file,token)=>{for(const id of ids.split(' ')){assert(history.has(id),id);rest[id]=[desc,proof(file,token)]}}
put('agenda.guardar','Tras corte, consultar ID del evento',v4+'agenda-bootstrap.js','createAgenda(')
put('equipos.guardar','Verificar alta pendiente por ID',v4+'equipment-create-session.js','createEquipment(')
put('ordenes.receipt ordenes.order-cancel-received','Lecturas puntuales para Joint según proveedor',v4+'receipt-bootstrap.js','createReceipt(')
put('ordentrabajo.delivery ordentrabajo.custody ordentrabajo.return','Preparar y verificar efectos físicos',mod+'ot-lifecycle.js','SVOTFirebaseRead.create(')
put('balancecompra.save-materials balancecompra.cancelar-preparacion','Revisión de fuentes Exterior si se usa el host',v4+'exterior-preparation-host.js','createExterior(')
put('presupuesto.guardar presupuesto.eliminar kits.guardar','ETag sólo en rama condicional y sin intercepción laboral',core+'guarded-writes.js','if-match')
put('productos.registrar-recuento','Tras corte, sólo GET del original y espejo si existe intento',mod+'inventory-count.js','const [row,mirror]=await Promise.all')
const types={A:'Local',B:'Firebase',C:'Firebase y evento',D:'Comando',E:'Servicio',F:'Selección previa',H:'Compatibilidad',P:'Política',L:'Diagnóstico local'}
const why={
 A:'Reutilizar sólo en contexto vigente. Invalidar al cambiar usuario o base.',
 B:'Conservar autorización y revisión. Retirar la lectura sólo con igual cobertura y frescura.',
 C:'Exigir condición sobre originales, comprobante, proyección recuperable y ocultación de datos viejos.',
 D:'Exigir autoridad, comparación al escribir, atomicidad del conjunto y resolución única sin reenvío.',
 E:'Exigir idéntico alcance sin exponer secretos ni omitir controles del proveedor.',
 F:'Acreditar custodia, revisión, comprobante y recuperación en la vía elegida antes de enviar.',
 H:'Retirar sólo tras agotar pendientes históricos y excluir consumidores.',
 P:'Excluir de tráfico. Reabrir si aparece lector, pantalla o ruta propia.',
 L:'Excluir de producción. Mantener sólo para diagnóstico local.'
}
const ops=[['N','Grupo','Responsable funcional propuesto','Operación','Tipo','Uso','Paso local','SDK Firebase','REST Firebase','Servidor o externo','Segundo plano o recuperación','Motivo y condición de retiro','Entrada','Evidencia adicional','Registro','Declaración','Dependencias']]
const groups=[['Grupo','Responsable funcional propuesto','Operaciones','Desglose','Servicios relacionados del grupo','Justificación y límite']]
const by={},office=mod+'office-stock-adapter.js'
for(const [m,,routes,reason] of decisions){
 const rows=list.filter(x=>x.module===m),counts={}
 assert(rows.length,m)
 for(const r of rows){
  const id=r.id,h=history.get(id),entry=r.writer||r.reader
  const hit=entry&&r.sources.find(f=>read(f).includes(entry))
  for(const f of r.sources)read(f)
  assert(!entry||hit,id)
  let k=classes[id],more=[],usage='Código identificado',local=r.writer?'Validar y preparar '+id.split('.')[1]:'Presentar '+m
  if(m==='procesos')k='B'
  if(m==='tareas')k='P'
  if(id==='sesion.diagnostico')k='L'
  if(/^ordentrabajo\.(delivery|custody|return)$/.test(id))k='F'
  if(/^balancecompra\.(joint-split|materialize-split)$/.test(id))k='H'

  assert(types[k],id)
  let sdk='—',server='—',bg='—',condition=why[k]
  if(h[3]==='Condicional'||h[3]==='Pendiente')usage='Condicionado al montaje o alcance'
  if(k==='A')local='Calcular o mostrar con datos autorizados de '+r.dependencies.join(', ')
  if(k==='B')sdk=(r.writer?'Guardar con revisión de ':'Consultar o escuchar ')+r.dependencies.join(', ')
  if(k==='C'){sdk='Solicitud o actualización aprobada con ID';server='Procesamiento comercial por evento';bg='Verificar terminal y publicación';usage='Según proveedor y activación'}
  if(k==='D'||k==='E')server=h[4].startsWith('/')?h[4].split(' ')[0]:(k==='D'?'/laboral/escritura según escritor':routes)
  if(server.startsWith('/laboral/escritura'))more.push(proof(core+'labor-writes.js','/laboral/escritura'))
  if(['agenda.guardar','agenda.eliminar','agenda.reprogramar','remitos.guardar','ordentrabajo.entrega-manual','empleados.eliminar'].includes(id)){
   sdk='Referencia o transacción interceptada por el escritor laboral'
   more.push(proof(core+'labor-writes.js','const watched='))
  }
  if(id==='agenda.eliminar'){
   sdk='Mantener una escucha puntual hasta confirmar la baja condicionada'
   more.push(proof(core+'guarded-writes.js',"remove&&route[1]==='agenda'"))
  }
  if(id==='empleados.eliminar'){
   sdk='Leer cuenta y haberes y conservar la ficha confirmada'
   server='/laboral/escritura con tres comparaciones'
   more.push(proof(app,'paths:[employee].concat(related)'))
  }
  if(id==='agenda.reprogramar')server='/laboral/disponibilidad y escritura protegida'
  if(id==='venta.preparar-eliminacion')server='/comerciales/ventas/eliminacion/impacto y /comerciales/ventas/eliminacion/preparar'
  if(id==='venta.confirmar-cambios')more.push(proof(core+'sale-writer.v1.js','await root.SVLaborWrites.atomic'))
  if(id==='venta.asignar-responsable')server='/comerciales/ventas/reasignar'
  if(id==='cuentacorriente.guardar-pago')server='/cobranzas/operacion'
  if(id==='clientes.guardar'){sdk='Reservar clave local de alta sin enviar datos';server='/laboral/escritura coordinada para ficha, índice, grupo y OT afectadas';bg='Comprobar el resultado pendiente antes de repetir el guardado';more.push(proof(core+'labor-writes.js','const identityRoots'),proof(v4+'client-address-edit.js','writer.atomic({paths,build})'))}
  if(id==='distribuidora.consultar-listas'){sdk='Escucha de listas';server='Directorio según configuración';more.push(proof(mod+'distribuidora-sales-balance.js','SVUserDirectory.read()'))}
  if(id==='usuarios.consultar'){server='/usuarios/directorio si habilitado';sdk='Alternativa de directorio según configuración'}
  if(id==='usuarios.guardar')server='/usuarios/administracion según operación'
  if(id==='usuarios.administrar-acceso')server='/usuarios/administracion o /usuarios/acceso según acción'
  if(id==='facturas.factura-externa'){sdk='Comprobante fiscal después de vincular venta';server='Transacción de venta interceptada. Verificar ambos efectos'}
  if(id==='facturas.emitir')server='emitirFactura'
  if(id==='facturas.probar-tfapp')server='testTFApp'
  if(id==='asistente.aprendizaje')server='/learn'
  if(id==='asistente.dictado')server='/transcribe'
  if(id==='notificaciones.preferencias-push')server='configuracionPush y registro según activación'
  if(id==='empleados.ajustar-bonificacion')server='Comando de corrección de pago o movimiento laboral'
  if(/^soporte\.(note|remote-close|close-unresolved|diagnose)$/.test(id))server='Requiere puerto submit y lectura de evidencia. Montaje a verificar'
  if(id==='proveedores.actualizar-cotizacion'){sdk='Persistir resultado autorizado';server='/cotizar o integración externa'}
  if(id==='agenda.eliminar')more.push(proof(core+'guarded-writes.js','const removeRecord='))
  if(id==='agenda.guardar')more.push(proof(core+'guarded-writes.js','const createRecord='))
  if(id==='asistente.consultar')condition+=' Interacción con el asistente remoto separada de la vista.'
  if(id==='notificaciones.consultar')bg='Presentación local sobre suscripciones disponibles'
  if(k==='F'){sdk='Aplicar sólo si el transporte directo fue seleccionado';server='/ot/ciclo o proveedor condicional si corresponde';bg='Resolver por la misma vía';usage='Según instalación';more.push(proof(mod+'ot-lifecycle.js','function physical'))}
  if(k==='H'){usage='Retirado del inicio normal';local='Compatibilidad de separación anterior'}
  if(k==='P'){usage='Sólo política de acceso';local='Sin operación independiente'}
  if(k==='L'){usage='Sólo desarrollo';server='Sonda de localhost'}
  if(m==='procesos'){local='Mostrar progreso de cotización';usage='Embebido en Proveedores';sdk='Escuchar por jobId';bg='Progreso de trabajo existente'}
  if(id==='presupuesto.guardar'||id==='presupuesto.eliminar'){sdk='Alta o modificación protegida del presupuesto';server='Titularidad comercial. /laboral/escritura si hay coordinación de identidad';more.push(proof(core+'labor-writes.js','const identityRoots'));more.push(proof(core+'commercial-ownership.js','/comerciales/'))}
  if(id==='clientes.eliminar'){server='Proveedor condicional de baja integral requerido. No acreditar montaje';sdk='Baja de domicilio separada';usage='Condicional o bloqueado'}
  if(id==='ordenes.receipt'||id==='ordenes.order-cancel-received'){server='Proveedor condicional Joint. Recepción aprobada por eventos sólo según configuración';bg='Correlacionar origen, operación y proyecciones';usage='Según proveedor';more.push(proof(v4+'receipt-transport.js','/v4/purchase/receipt/'))}
  if(id==='ordenes.analizar-pdf'){local='Identificar archivo y revisar propuesta';server='Asistente /purchase-import para análisis remoto';condition+=' No aplicar automáticamente.'}
  if(id==='productos.registrar-recuento'){sdk='Leer producto y espejo. Aplicar ajuste por SKU';bg='Conciliar por UID, base y SKU al reabrir. Sin reenvío ni compromiso global'}
  const actions={'productos.consultar-stock-oficina':['listar','detalle'],'productos.consultar-procedencia-stock':['historial'],'productos.ajustar-stock-oficina':['ajustar']}[id]
  if(actions){server=actions.map(x=>'/stock-oficina/'+x).join(' ');for(const x of actions)more.push(proof(office,"request('"+x+"'"))}
  if(id==='configuracion.actualizar-dolar')server='API externa de cotización'
  if(id==='cuentacorriente.consultar'){
   server='Sólo detalle o comprobante: /cuentas/preparar, /cuentas/extracto, /cuentas/comprobante'
   usage='Listado Firebase y detalle condicionado'
   more.push(proof(mod+'client-account-host.v1.js','/cuentas/extracto?'))
   bg='Suscripción de disponibilidad'
  }
  if(id==='clientes.consultar'){server='Sólo al abrir historial: /clientes/historial';usage='Listado Firebase y detalle condicionado';bg='Vigilar publicación del historial'}
  if(id==='sesion.iniciar')sdk='Firebase Auth'
  if(id==='sesion.cerrar')sdk='Cerrar sesión y retirar listeners'
  if(id==='agenda.guardar'||id==='equipos.guardar')bg='Consultar intención previa antes de emitir otra'
  if(id==='caja.guardar'){sdk='Transacción sobre el día';bg='Resolver marcador del movimiento o cierre'}
  if(id==='notificaciones.preferencias-push')bg='Registro de dispositivo y despacho condicionado'
  if(id==='comisiones.generar')bg='Evento de comisión con terminal por operación'
  if(id==='proveedores.actualizar-cotizacion')bg='Trabajo identificado por jobId'
  if(['reportes','estadisticas','rentabilidad'].includes(m))bg='Vigilar disponibilidad de páginas y cuentas'
  if(pin[id])more.push(proof(...pin[id]))
  if(rest[id])more.push(rest[id][1])
  if(id==='tareas.consultar'||id==='procesos.consultar')assert(!entry)
  by[k]=(by[k]||0)+1;counts[k]=(counts[k]||0)+1
  ops.push([+h[1],m,owner[m],id,types[k],usage,local,sdk,rest[id]?.[0]||'—',server,bg,reason+' '+condition,hit?proof(hit,entry)+' '+entry:'Sin entrada propia',Array.from(new Set(more)).join(' · '),r.status,r.transport,r.dependencies.join(', ')])
 }
 groups.push([m,owner[m],rows.length,Object.entries(counts).map(([k,n])=>types[k]+' '+n).join(' / '),routes,reason])
}
const extrasTable=[['Grupo','Responsable propuesto','Paso fuera del recuento de IDs','Transporte','Control para retirar o consolidar','Evidencia']]
function extra(m,action,way,rule,file,token){
 assert(owner[m]);extrasTable.push([m,owner[m],action,way,rule,proof(file,token)])
}
extra('empleados','Alta de empleado','SDK interceptable por escritor laboral','Exigir identidad, unicidad y acuse',app,"fbPush(window.fbRef(window.fbDB, 'sisventas/empleados')")
extra('empleados','Editar ficha','SDK interceptable por escritor laboral','Verificar versión y conservar vínculos',app,"fbUpdate(window.fbRef(window.fbDB, 'sisventas/empleados/' + fbKeyEmp)")
extra('empleados','Baja y reactivación','Transacción de ficha y adjunto independiente','Conservar historia y resolver adjunto huérfano. No equivale a eliminar',app,'async function confirmarEstadoEmpleado(')
extra('clientes','Baja y reactivación','Escritor laboral atómico','Verificar cliente, índice y grupo, separados del borrado físico',app,'result=await escritor.atomic({paths:enlace?')
extra('venta','Retorno a presupuesto','Servidor, capacidades y comando','Respetar titularidad, importes, vínculos y presupuesto original',app,"purpose:'sale-return-to-budget'")
extra('presupuesto','Conversión en venta','SDK y preparación comercial','Respetar versión, contador y operación idempotente',app,'async function _svCargaOperacion__convertirPresupuestoEnVentaAtomico(')
extra('presupuesto','Borradores compartidos con venta','SDK por UID e ID','No usar una copia de otra sesión',mod+'commercial-drafts.js','window.fbRunTransaction(')
extra('caja','Cierre de día','Transacción SDK','Firma de movimientos y marcador único',app,'function _cajaGuardarCierreAtomico(')
extra('ordentrabajo','Conteo desde OT','Servidor /inventario/contar-desde-ot','No confundir con ajuste de Oficina ni recuento directo',mod+'ot-office-count.js','/inventario/contar-desde-ot')
extra('clientes','Historial en detalle','Servidor /clientes/historial','Comprobar acceso y disponibilidad tras la consulta',mod+'client-history-bootstrap.v1.js','/clientes/historial')
extra('agenda','Resolución tras reconectar','REST Firebase','Sólo leer antes de reintentar',v4+'agenda-bootstrap.js',"addEventListener?.('online'")
extra('productos','Índice interno y público','Evento Firebase','Conservar separación de datos privados','cloud-functions/product-picker-index/index.js','exports.projectProductPickerIndex')
extra('catalogo','Índice público','Evento Firebase','Conservar frescura y campos publicables','cloud-functions/product-picker-index/index.js','exports.projectPublicProductPickerIndex')
extra('cuentacorriente','Comprobar publicación de cuentas','Escucha SDK','Ocultar saldos anteriores hasta recuperar consistencia',mod+'client-account-host.v1.js','Availability.subscribe(')
extra('reportes','Publicación de informes, estadísticas y rentabilidad','Escucha SDK','Validar cobertura, identidad y generación antes de reutilizar',mod+'commercial-report-host.v1.js','SVPurchaseProjectionAvailability')
extra('ordenes','Recuperar al volver la conexión','Evento online y puerto elegido','No reenviar una intención incierta',v4+'receipt-bootstrap.js',"addEventListener?.('online'")
unique(extrasTable.slice(1).map(x=>x[0]+x[2]),'auxiliar')
const legacy=JSON.parse(read('docs/OPTIMIZACION_SERVIDOR_20261125.json')),v=JSON.parse(read('docs/V4_SERVER_ACTIONS.json'))
const routes=new Map(),actions=new Set(),bg=[['Servicio','Acción o evento','Modo','Estado','Fuente']]
let inputs=0
function route(service,method,url,action,source,mode){
 const id=[service,method,url].join(' '),key=id+' '+action
 assert(!actions.has(key),'acción repetida '+key);actions.add(key);inputs++
 if(!routes.has(id))routes.set(id,{service,method,url,names:new Set(),refs:new Set(),mode})
 const r=routes.get(id)
 if(action)r.names.add(action)
 r.refs.add(source)
}
const router=read(api),start=router.indexOf('const server = http.createServer')
assert(start>0)
const literals=new Set([...router.slice(start).matchAll(/['"]((?:\/[a-z][a-z0-9_-]*)+(?:\/[a-z0-9_-]+)*)['"]/g)].map(m=>m[1]))
for(const suffix of ['/anular','/emitir','/opciones','/operacion','/revisar'])literals.delete(suffix)
const own=[...legacy.routes,...v.routes]
for(const literal of literals)assert(own.some(r=>r.route===literal),'ruta nueva '+literal)
for(const r of own){
 const url=r.route
 let token=url
 if(/^\/comerciales\/(ventas|presupuestos)(\/|$)/.test(url)&&!url.includes('/elimin'))token='(ventas|presupuestos)'
 else if(url.startsWith('/commercial/dashboard/'))token='(?:ventas|pagos|ordenes_trabajo)'
 else if(url.endsWith('/:hash'))token='[a-f0-9]{64}'
 else if(url==='/')token='const server = http.createServer'
 const source=where(api,token),isBg=url.startsWith('/internal/')
 route(r.service,r.method,url,'',source,isBg?'Interno, verificar activación':'Router principal')
 if(isBg)bg.push([r.service,url,'HTTP interno',url.endsWith('-probe')?'Diagnóstico':'Exige emisor autorizado',source])
}
for(const r of legacy.otherServices){
 const {source,route:url,action,service,method}=r
 const token=service==='asistente'?"'"+url+"'":service==='compras-nixa'?url:service==='emitirFactura'?'exports.emitirFactura':action||url
 const ref=where(source,token)
 const background=method==='conditional export'?!read(source).includes('exports.'+action+' = onRequest('):method!=='POST'
 if(action&&background)bg.push([service,action,method,service==='push-experiment'?'Exportación condicional':'Función declarada',ref])
 route(service,method,url||action,action||'',ref,method==='POST'?'Servicio separado':'Evento o exportación')
}
const picker='cloud-functions/product-picker-index/index.js'
for(const name of ['projectProductPickerIndex','projectPublicProductPickerIndex']){
 const ref=where(picker,'exports.'+name)
 route('product-picker-index','signal',name,name,ref,'Proyección')
 bg.push(['product-picker-index',name,'signal','Declarado',ref])
}
route('cotizador','POST','/operaciones/ot/corregir-producto-instalado','',where('cotizador/ot-installed-product-command.js','/operaciones/ot/corregir-producto-instalado')+' + '+where(api,'pathname===installedProductCorrectionModule.PATH'),'Constante en router')
route('compras-nixa','POST','/compras/ordenes/anular','',where('cotizador/purchase-delete-server.js','/compras/ordenes/anular'),'Condicional a cancelCommand')
for(const tail of ['confirm','annul']){
 const url='/v4/purchase/receipt/'+tail
 route('joint','POST',url,'',where('cotizador/oc-standalone-lease-v4.js',url)+' + '+where('cotizador/purchase-receipt-transport-v4.js','/v4/purchase/receipt/'),'Proveedor alternativo. Sin montaje acreditado')
}
route('joint','POST','/v4/ot/materials','',where('cotizador/ot-joint-transport-v4.js','/v4/ot/materials'),'Proveedor alternativo. Sin montaje acreditado')
for(const tail of ['','/read','/revoke'])route('propuestas','POST','/api/proposal-shares'+tail,'',proof(mod+(tail==='/read'?'proposal-share-viewer':'proposal-share')+'.js','api/proposal-shares'),'Destino cliente. Verificar host')
const routeRows=[['Servicio','Método o disparador','Destino','Acciones agrupadas','Alcance','Fuente']]
for(const r of routes.values())routeRows.push([r.service,r.method,r.url,[...r.names].join(', '),r.mode,[...r.refs].join(' · ')])
const clean=[['Paso','Destino','Referencia directa comprobada']]
for(const [id,token]of Object.entries({listar:'listar',detalle:'detalle',historial:'historial',ajustar:'ajustar'}))clean.push(['Oficina','/stock-oficina/'+id,proof(office,"request('"+token+"'")])
clean.push(['OT','/inventario/contar-desde-ot',proof(mod+'ot-office-count.js','/inventario/contar-desde-ot')],['Recuento directo','SDK por SKU',proof(mod+'inventory-count.js','SVOperationalWrites')])
assert.equal(clean.length,7)
unique(clean.slice(1).map(x=>x[1]),'stock')
const ordered=ops.slice(1).sort((a,b)=>a[0]-b[0])
ordered.forEach((r,i)=>assert.equal(r[0],i+1))
assert.equal(ordered.length,183)
assert.equal(groups.slice(1).reduce((n,r)=>n+r[2],0),183)
for(const f of [reg,'index.html',api])read(f)
const scan=[app,...['js/core','js/modules'].flatMap(d=>fs.readdirSync(p.join(root,d),{recursive:true}).filter(x=>x.endsWith('.js')&&!x.startsWith('version.v3.')).map(x=>d+'/'+x.replaceAll('\\','/')))]
for(const file of [...scan,'index.html'])assert(!/sisventas\/tareas\b|id=["']page-tareas["']/.test(read(file)),'revisar Tareas en '+file)
for(const f of [office,core+'labor-writes.js',mod+'inventory-count.js',v4+'receipt-bootstrap.js',v4+'agenda-bootstrap.js'])assert(loaded.has(f),'falta carga '+f)
const clientDelete=list.find(x=>x.id==='clientes.eliminar')
assert(['clientes_unificados','pagos','relaciones','comprobante'].every(k=>clientDelete.dependencies.includes(k)),'dependencias de eliminación')
const secondary=require('../qa/v4-secondary-domain-audit.cjs')
const tables={'183':[ops[0],...ordered],'45':groups,complementos:extrasTable,rutas:routeRows,fondo:bg,inventario:clean}
secondary.updateRows(tables[183],secondary.verify(root))
for(const [name,table] of Object.entries(tables))csv(name,table)
const result={base,rows:Object.fromEntries(Object.entries(tables).map(([k,v])=>[k,v.length-1])),by,routeActions:inputs,merged:inputs-routes.size,
 pendingRegistry:list.filter(x=>x.status==='pending').length,added:list.filter(r=>!history.has(r.id)),removed:[...history.keys()].filter(id=>!list.some(r=>r.id===id))}
const pins=Object.fromEntries([...texts].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([f,t])=>[f,sha(t)]))
result.inputs=sha(JSON.stringify(pins));result.tables=sha(JSON.stringify(tables))
fs.writeFileSync(p.join(out,'evidence.json'),JSON.stringify({result,pins},null,2))
const expected=require('./expected.json')
assert.deepEqual(result,expected,'Cambió la cobertura o el código. Cotejar evidence.json antes de actualizar el contrato.')
console.log(result)
