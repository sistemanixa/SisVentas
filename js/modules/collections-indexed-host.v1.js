(function(root){'use strict';
const sales=root.SVCommercialPagesHost;if(!sales)return;
let paused=false,presentation=null,watchGeneration=0,resumingTask=null;let bootReady=false,bootTask=null,bootContext=null,bootTaskContext=null,bootSequence=0,enabled=false,reader=null,metadata=null,metadataContext=null,state=null,pending=null,epoch=0,stop=null,observed=null,selectionEpoch=0,claimed=false,searchTimer=null,pickerTimer=null,pickerResolve=null,listPending=false;
const actions=new Map(),annulling=new Map();
const route=()=>root._svPaginaDesdeRuta?.()||String(root.location?.hash||'').replace(/^#\//,''),target=()=>route()==='cobranzas';
const allowed=()=>!root._impersonacionOriginal&&root.permisoModulo?.('cobranzas')===true&&root.svPuedeLeerDominio?.('pagos')===true;
const capture=()=>({uid:root.currentUserUid,role:root.currentRole,auth:root.fbAuth?.currentUser,db:root.fbDB,url:root.fbDB?.app?.options?.databaseURL,session:root._svOperacionesSesionEpoch,permissionRevision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0,route:route(),hidden:document.hidden,viewing:!!root._impersonacionOriginal,canReadPayments:allowed(),online:root.navigator?.onLine!==false&&root.SVConnectionMonitor?.canSync?.()!==false});
const authorized=c=>!!c?.uid&&!!c.auth&&c.auth.uid===c.uid&&!!c.db&&!c.viewing&&c.canReadPayments;
const sameActor=(a,b)=>a&&b&&authorized(b)&&a.uid===b.uid&&a.role===b.role&&a.auth===b.auth&&a.db===b.db&&a.url===b.url&&a.session===b.session&&a.permissionRevision===b.permissionRevision;
const same=(a,b)=>sameActor(a,b)&&a.route===b.route&&!b.hidden&&b.online;
const observedNewer=page=>{if(!observed)return false;const at=observed.lastIndexOf('|');return observed.slice(0,at)===page.generation&&Number(observed.slice(at+1))>page.revision;};
const active=()=>target()&&bootReady&&enabled&&sameActor(bootContext,capture()),text=(id,value)=>{const node=document.getElementById(id);if(node)node.textContent=value;},money=value=>(value/100).toLocaleString('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2}),esc=value=>root.escapeHTML(String(value??''));
function beginList(retain=false){listPending=true;if(retain){text('cob-contador','Actualizando…');return;}const body=document.getElementById('pagos-tbody');if(body){body.style.visibility='hidden';body.setAttribute('inert','');body.setAttribute('aria-busy','true');}text('cob-contador','Cargando…');const status=document.getElementById('cob-contador');if(status&&root.SisVentas?.carga?.estado)status.innerHTML=root.SisVentas.carga.estado('Cargando…');for(const button of document.getElementById('cob-paginacion')?.querySelectorAll('button')||[])button.disabled=true;}
function endList(){listPending=false;const body=document.getElementById('pagos-tbody');if(body){body.style.visibility='';body.removeAttribute('inert');body.removeAttribute('aria-busy');}}
function filters(){const tab=root._cobFiltroActual||'todos';return{...(Array.isArray(root._ccCobrosSeleccionados)?{selection:root._ccCobrosSeleccionados.slice()}:{}),text:document.getElementById('cob-buscador')?.value||'',medium:document.getElementById('cob-filtro-medio')?.value||'',...(tab==='hoy'?{day:root.svFechaLocalISO()}:tab==='mes'?{month:root.svMesLocalISO()}:{}),...(tab==='anulados'?{cancelled:true}:{})};}
function clear(){document.getElementById('pagos-tbody')?.replaceChildren();endList();document.getElementById('cob-paginacion')?.replaceChildren();text('cob-contador','');for(const id of ['cob-met-cobrado','cob-met-pendiente','cob-met-promedio'])text(id,'—');}
function metrics(){if(!active())return false;if(!metadata){for(const id of ['cob-met-cobrado','cob-met-pendiente','cob-met-promedio'])text(id,'Cargando…');return true;}const month=root.svMesLocalISO(),sum={paidCents:0,payments:0};for(const [date,day]of Object.entries(metadata.totals.days||{}))if(date.startsWith(month)){sum.paidCents+=day.paidCents||0;sum.payments+=day.payments||0;}text('cob-met-cobrado',money(sum.paidCents));text('vm-cobrado-sub2',sum.payments+' cobros este mes');text('cob-met-promedio',money(sum.payments?sum.paidCents/sum.payments:0));text('cob-met-promedio-sub',sum.payments?'en '+sum.payments+' cobros':'sin cobros este mes');text('cob-met-pendiente',money(metadata.totals.debtCents));text('cob-met-pendiente-sub',metadata.totals.debtorCount+' clientes con saldo');return true;}
function actionIcon(icon,busy){return busy?'<span class="sv-operation-spinner" aria-hidden="true"></span>':'<i class="ti '+icon+'" aria-hidden="true"></i>';}
function button(action,key,icon,title,busy=false){
 if(busy)title='Anulando cobro…';
 return '<button type="button" class="btn btn-sm btn-icon" data-collection-action="'+action+'" data-payment-key="'+esc(key)+'" title="'+title+'" aria-label="'+title+'"'+(busy?' disabled aria-busy="true"':'')+'>'+actionIcon(icon,busy)+'</button>';
}
function paintAnnulButton(key,busy){
 for(const button of document.querySelectorAll('#pagos-tbody [data-collection-action="annul"]')){
  if(button.dataset.paymentKey!==key)continue;
  button.disabled=busy;
  button.title=busy?'Anulando cobro…':'Anular cobro';
  button.setAttribute('aria-label',button.title);
  if(busy)button.setAttribute('aria-busy','true');
  else button.removeAttribute('aria-busy');
  button.innerHTML=actionIcon('ti-ban',busy);
 }
}
function paint(){if(!active()||!state||listPending)return;const body=document.getElementById('pagos-tbody');if(!body)return;
 body.innerHTML=state.rows.length?state.rows.map(row=>{const value=row.cancelled?'<s>'+money(row.amountCents)+'</s> <span style="color:var(--red);font-size:11px">ANULADO</span>':'<span style="color:var(--green);font-weight:500">'+money(row.amountCents)+'</span>'+(row.isUSD?'<div style="font-size:10px;color:var(--blue)">USD '+Number(row.amountUSD).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+' · TC '+Number(row.exchangeRate).toLocaleString('es-AR')+(row.manualQuote?' manual':'')+'</div>':''),balance=row.cancelled?'<span style="color:var(--red);font-size:11px">Anulado</span>':row.balanceAfterCents===null?'—':'<span style="color:var(--'+(row.balanceAfterCents===0?'green':'amber')+')">'+money(row.balanceAfterCents)+'</span>',canSale=row.saleKey&&(root.currentRole==='admin'||row.ownerUid===root.currentUserUid)&&(root.permisoModulo?.('detalle')||root.permisoModulo?.('venta'));
 return '<tr data-fecha="'+esc(row.date)+'" data-medio="'+esc(row.medium)+'" data-anulado="'+(row.cancelled?'1':'0')+'"'+(row.cancelled?' style="background:rgba(239,68,68,.08);opacity:.7"':'')+'><td style="font-family:monospace;font-size:12px">'+esc(row.saleNumber||'—')+'</td><td>'+esc(root.nombreClienteVigente?.({cliente:row.client,clienteFbKey:row.clientRecordKey},row.client)||row.client)+'</td><td style="color:var(--text3)">'+esc(root._mostrarFecha?.(row.date)||row.date)+'</td><td>'+esc(root.formatoMedioPago?.(row.medium)||row.medium)+'</td><td style="text-align:right">'+value+'</td><td style="text-align:right">'+balance+'</td><td style="text-align:right;white-space:nowrap"><div style="display:flex;justify-content:flex-end;gap:4px">'+(canSale&&!row.cancelled?button('sale',row.key,'ti-external-link','Ver venta'):'')+(!row.cancelled?button('receipt',row.key,'ti-file-invoice','Ver recibo'):'')+(!row.cancelled||row.hasReceipt?button('document',row.key,'ti-paperclip',row.hasReceipt?'Ver comprobante adjunto':'Elegir PDF o imagen · hasta 2 MB'):'')+(!row.cancelled&&root.tienePermiso?.('cobranzas.anular')===true?button('annul',row.key,'ti-ban','Anular cobro',annulling.has(row.key)&&sameActor(annulling.get(row.key),capture())):'')+'</div></td></tr>';}).join(''):'<tr><td colspan="7" style="text-align:center;color:var(--text3);padding:24px">'+(state.hasMore?'Hay más registros por revisar. Usá Siguiente para continuar.':'No hay cobros para los filtros seleccionados.')+'</td></tr>';
 text('cob-contador',state.rows.length+' cobros en esta página'+(state.hasMore?' · hay más':''));const pager=document.getElementById('cob-paginacion');if(pager){pager.innerHTML='<button class="btn btn-sm" data-collections-prev'+(!state.stack.length?' disabled':'')+'>Anterior</button><span>Página '+(state.stack.length+1)+'</span><button class="btn btn-sm" data-collections-next'+(!state.hasMore?' disabled':'')+'>Siguiente</button>';pager.querySelector('[data-collections-prev]').onclick=()=>{if(pending||!state.stack.length)return;state.cursor=state.stack.pop();void load(false);};pager.querySelector('[data-collections-next]').onclick=()=>{if(pending||!state.hasMore)return;state.stack.push(state.cursor);state.cursor=state.next;void load(false);};}
 body.querySelectorAll('[data-collection-action]').forEach(node=>node.onclick=()=>void action(node.dataset.collectionAction,node.dataset.paymentKey,node));metrics();root.SVSaleReturnV4?.paymentPainted?.(body);
}
function failSources(error){for(const key of ['ventas','pagos'])root.SVDataReadiness?.beginSource?.(key,'collections-indexed')?.[error?'error':'cancel']();}
async function load(reset=false,retain=false){if(!active()||document.hidden)return;const context=capture();if(metadata&&!same(metadataContext,context)){metadata=null;metadataContext=null;clear();}if(!context.online){clear();text('cob-contador','Sin conexión. No se pudieron verificar los cobros.');return;}if(!enabled){clear();text('cob-contador','Los resúmenes de Cobranzas todavía no están preparados.');failSources(true);return;}
 const at=++epoch,query=filters(),observedStart=observed;if(root.SVCollectionSearchModel.normalize(query.text).length===1){reader.reset({retainPages:true});pending=null;state=null;document.getElementById('pagos-tbody')?.removeAttribute('inert');document.getElementById('pagos-tbody')?.removeAttribute('aria-busy');document.getElementById('pagos-tbody')?.replaceChildren();document.getElementById('cob-paginacion')?.replaceChildren();endList();text('cob-contador','Escribí al menos 2 caracteres para buscar.');return;}reader.reset({retainPages:true});if(retain&&state)state={...state,stack:state.stack.slice(),revision:null};else if(reset||!state)state={rows:[],cursor:null,next:null,stack:[],hasMore:false,filters:query,revision:null};const current=state,known=!retain&&metadata&&same(metadataContext,context)&&observed===metadata.generation+'|'+metadata.revision?metadata:null;
 beginList(retain);const sources=!known?['ventas','pagos'].map(key=>root.SVDataReadiness?.beginSource?.(key,'collections-indexed')):[];
 const task=(async()=>{try{const first=!known&&!query.selection&&!query.text&&current.cursor==null&&current.revision==null&&reader.paymentPage?
    await reader.paymentPage(query):null;
   const [totals,page]=first?[{totals:first.totals,generation:first.generation,revision:first.revision},first]:await Promise.all([known||reader.totals({collection:true}),(query.selection?reader.selectedPayments(query.selection,{filters:query,cursor:current.cursor,take:50,expectedRevision:current.revision??known?.revision}):reader.searchCollections('payments',{text:query.text,filters:query,cursor:current.cursor,take:50,expectedRevision:current.revision??known?.revision}))]);if(at!==epoch||!same(context,capture()))return;if(totals.revision!==page.revision||totals.generation!==page.generation||observedNewer(page)||observed&&observed!==observedStart&&observed!==page.generation+'|'+page.revision)throw Object.assign(Error('Los cobros cambiaron. Volvé a actualizar.'),{code:'SV_PAGE_CHANGED'});metadata=totals;metadataContext=context;observed=page.generation+'|'+page.revision;current.rows=page.rows;current.next=page.cursor;current.hasMore=page.hasMore;current.revision=page.revision;current.filters=query;presentation={context,page:route(),filters:JSON.stringify(query)};sources.forEach(source=>source?.ready());root.svMarcarDatoInicialListo?.('ventas');root.svMarcarDatoInicialListo?.('pagos');listPending=false;paint();endList();}catch(error){if(at!==epoch)return;if(error.name==='AbortError'){sources.forEach(source=>source?.cancel());return;}if(error.code==='SV_PAGE_CHANGED'&&(known||!reset)){metadata=null;pending=null;return load(true,retain);}metadata=null;state=null;reader.reset();sources.forEach(source=>source?.error());clear();text('cob-contador',error.message);}finally{if(at===epoch){pending=null;endList();}}})();pending=task;return task;
}
async function start(resume){
 const context=capture();
 if(bootReady&&!sameActor(bootContext,context)||bootTask&&!same(bootTaskContext,context))reset();
 if(!same(context,context))return;
 if(bootReady)return resume();
 if(!bootTask){
  const sequence=++bootSequence;bootTaskContext=context;beginList();
  bootTask=(async()=>{
   const cfg=(await root.fbGet(root.fbRef(context.db,'sv_commercial_pages_config'))).val();
   if(sequence!==bootSequence||!same(context,capture()))return;
   enabled=cfg?.ready===true&&cfg.schema===1&&cfg.nativeCollectionsReady===true&&cfg.nativeCollectionsSchema===1;
   reader=enabled?(root.SVCommercialPagesReader.createShared||root.SVCommercialPagesReader.create)({sdk:{ref:root.fbRef,get:root.fbGet,query:root.fbQuery,orderByKey:root.fbOrderByKey,startAt:root.fbStartAt,limitToFirst:root.fbLimitToFirst},capture,readiness:root.SVDataReadiness,detailRead:async(kind,id,c)=>{
    if(kind!=='sales')return (await root.fbGet(root.fbRef(c.db,'sisventas/pagos/'+id))).val();
    if(root.SISVENTAS_FUNCTIONS?.saleOriginalSDK===true&&c.role==='admin'&&root.permisoModulo?.('detalle')===true)
     return root.SVCommercialPagesReader.saleOriginal(root,id,c,()=>c.valid()&&same(c,capture())&&active());
    return (await root.SVCommercialOwnership.request('ventas','registro/'+encodeURIComponent(id))).record;
   }}):null;
   bootContext=context;bootReady=true;if(!enabled)endList();
  })().finally(()=>{if(sequence===bootSequence){bootTask=null;bootTaskContext=null;}});
 }
 const task=bootTask,sequence=bootSequence;await task;
 if(sequence===bootSequence&&bootReady&&same(context,capture())&&sameActor(bootContext,capture()))return resume();
}
function ensure(force=false,resuming=false){if(!active()||document.hidden)return false;claimed=true;root._fbCargaTodoActiva=true;if(!resuming){root.fbCargarClientes?.();root.fbCargarClientesUnificados?.();}root.SVCommercialOwnership?.stopDomain?.('ventas');root._ventasListenerActivo=false;root._svPagosStop?.();root._svPagosStop=null;root._pagosListenerActivo=false;
 if(!stop&&enabled){const watchId=++watchGeneration,watchActor=capture();stop=root.fbOnValue(root.fbRef(root.fbDB,'sv_commercial_pages/v1/coverage'),snap=>{if(document.hidden||watchId!==watchGeneration||!same(watchActor,capture()))return;const value=snap.val();if(value?.ready!==true||value.schema!==1||!Number.isSafeInteger(value.revision)||value.revision<1||typeof value.generation!=='string'){retire();clear();text('cob-contador','No se pudo verificar el acceso a Cobranzas.');failSources(true);return;}const next=value.generation+'|'+value.revision;if(observed&&observed!==next){observed=next;void refresh(true);}else{observed=next;if(metadata&&next!==metadata.generation+'|'+metadata.revision&&!pending)void refresh(true);}},()=>{if(document.hidden||watchId!==watchGeneration||!same(watchActor,capture()))return;retire();clear();text('cob-contador','No se pudo verificar el acceso a Cobranzas.');failSources(true);});}
 if(!force&&state&&metadata&&same(metadataContext,capture())&&JSON.stringify(state.filters)===JSON.stringify(filters())){if(!resuming&&!canRetainView('cobranzas'))paint();return pending||Promise.resolve(metadata);}return pending||load(force||!state);
}
function render(){if(!active())return false;const query=filters();if(query.text&&query.text!==state?.filters?.text){clearTimeout(searchTimer);epoch++;reader.reset({retainPages:true});pending=null;beginList();searchTimer=setTimeout(()=>{searchTimer=null;if(active()&&!document.hidden)void load(true);},180);return true;}clearTimeout(searchTimer);searchTimer=null;if(!state||JSON.stringify(state.filters)!==JSON.stringify(query))return load(true);paint();return true;}
async function refresh(retain=false){if(!active()||document.hidden)return;retain=retain===true&&canRetainView('cobranzas');if(!retain)metadata=null;root._svPagedPaymentDetail=null;reader?.reset({retainPages:retain});return load(true,retain);}
function canRetainView(page){return page==='cobranzas'&&target()&&active()&&!!state&&!!metadata&&!!presentation&&sameActor(presentation.context,capture())&&presentation.filters===JSON.stringify(filters())&&JSON.stringify(state.filters)===JSON.stringify(filters());}
function pauseVisible(){resumingTask=null;paused=true;watchGeneration++;cancelPicker();clearTimeout(searchTimer);searchTimer=null;epoch++;selectionEpoch++;reader?.reset({retainPages:true});stop?.();stop=null;pending=null;listPending=false;root._svPagedPaymentDetail=null;root._svPagedCollectionSelected=null;document.getElementById('cob-drop')?.replaceChildren();endList();}
function resumeRetainedVisibility(){if(resumingTask)return resumingTask;const task=performResume().finally(()=>{if(resumingTask===task)resumingTask=null;});resumingTask=task;return task;}
async function performResume(){
 if(!paused||!canRetainView('cobranzas')){paused=false;return ensure(true);}const c=capture(),at=epoch;
 try{const [cfg,snapshot]=await Promise.all(['sv_commercial_pages_config','sv_commercial_pages/v1/coverage'].map(path=>root.fbGet(root.fbRef(c.db,path))));if(at!==epoch||!same(c,capture()))return;const config=cfg.val(),coverage=snapshot.val();
 if(config?.ready!==true||config.schema!==1||config.nativeCollectionsReady!==true||config.nativeCollectionsSchema!==1||coverage?.ready!==true||coverage.schema!==1||!Number.isSafeInteger(coverage.revision)||coverage.revision<1||typeof coverage.generation!=='string'||coverage.generation!==config.generation){retire();clear();text('cob-contador','No se pudo verificar el acceso a Cobranzas.');failSources(true);return;}
 paused=false;observed=coverage.generation+'|'+coverage.revision;ensure(false,true);if(metadata&&(coverage.revision!==metadata.revision||coverage.generation!==metadata.generation))return refresh(true);
 }catch(error){if(at!==epoch||!same(c,capture()))return;retire();clear();text('cob-contador','No se pudo verificar el acceso a Cobranzas.');failSources(true);}
}
function cancelPicker(){clearTimeout(pickerTimer);pickerTimer=null;const done=pickerResolve;pickerResolve=null;done?.();}
async function searchCollection(value){cancelPicker();const box=document.getElementById('cob-drop');if(!box||!active())return;const query=String(value||'').trim(),version=++selectionEpoch,context=capture();root._svPagedCollectionSelected=null;if(query.length<2){box.style.display='none';return;}box.style.display='block';box.textContent='Buscando…';await new Promise(resolve=>{pickerResolve=resolve;pickerTimer=setTimeout(()=>{pickerTimer=null;pickerResolve=null;resolve();},250);});if(version!==selectionEpoch||!active()||!same(context,capture()))return;try{const result=await reader.searchCollections('collection',{text:query,filters:{cancelled:false},take:15});if(version!==selectionEpoch||!same(context,capture()))return;box.replaceChildren();for(const row of result.rows){if(row.totalCents===0)continue;const node=document.createElement('button');node.type='button';node.className='di';node.style.width='100%';node.textContent=row.number+' · '+row.client+' · '+(row.balanceCents>0?'Saldo '+money(row.balanceCents):'✓ Cobrado');node.onmousedown=event=>event.preventDefault();node.onclick=async()=>{if(version!==selectionEpoch||!same(context,capture())||node.disabled||node.isConnected===false)return;node.disabled=true;try{const selected=await reader.selection(row.key);if(version!==selectionEpoch||!same(context,capture()))return;const actual=selected.row;if(!actual||['key','number','conversionId','presupuestoFbKey'].some(k=>actual[k]!==row[k]))throw Error('La venta cambió. Volvé a buscarla antes de cobrar.');root._svPagedCollectionSelected={...(actual.presupuestoFbKey?{presupuestoFbKey:actual.presupuestoFbKey}:{}),...(actual.conversionId?{conversionId:actual.conversionId}:{}),fbKey:actual.key,id:actual.number,cliente:actual.client,clienteFbKey:actual.clientRecordKey,total:actual.totalCents/100,totalPagado:actual.paidCents/100,_svPagedCollectionRecord:true};root.selVentaCob(actual.number,actual.client,money(actual.totalCents),money(actual.paidCents),money(actual.balanceCents));}catch(error){if(version===selectionEpoch&&same(context,capture()))root.notify?.(error.message);}finally{node.disabled=false;}};box.appendChild(node);}if(!box.childNodes.length)box.textContent=result.hasMore?'Hay más resultados por revisar. Agregá otro dato a la búsqueda.':'Sin coincidencias';}catch(error){if(version===selectionEpoch&&same(context,capture())&&error.name!=='AbortError')box.textContent=error.message;}}
function receiptMatches(payment,saleKey,number,amount){
 const raw=payment.monto??payment.importe;
 if(!Number.isSafeInteger(amount)||!['string','number'].includes(typeof raw)||!String(raw).trim()||!Number.isFinite(Number(raw)))return false;
 const money=root.SVCommercialMoney;
 if(money?money.cents(money.decimal(Number(raw)))!==amount:Number(raw)!==amount/100)return false;
 const optional=(value,expected)=>value==null||value===''||
  (['string','number'].includes(typeof value)&&String(value).trim()===expected);
 return [payment.ventaFbKey,payment.ventaKey,payment.ventaGeneradaFbKey,payment.ventaOrigenFbKey].every(k=>optional(k,saleKey))&&
  [payment.ventaId,payment.idVenta,payment.venta].every(n=>optional(n,number));
}
async function previewReceipt(row,node,current){
 const page=state,at=epoch,key=row.key,saleKey=row.saleKey,number=row.saleNumber;
 const revision=page.revision,amount=row.amountCents,valid=root.svCapturarContextoOperacion?.();
 const live=()=>current()&&(!valid||valid())&&epoch===at&&state===page&&page.revision===revision&&
  !listPending&&node.isConnected!==false&&page.rows.includes(row)&&!row.cancelled&&row.key===key&&
  row.saleKey===saleKey&&row.saleNumber===number&&row.amountCents===amount;
 if(!live()||document.getElementById('cobro-recibo-visor'))return;
 const {record:original,summary}=await reader.detail('payments',key);
 const record=original.monto==null?{...original,monto:original.importe}:original;
 const linked=()=>live()&&summary.key===key&&!summary.cancelled&&summary.saleKey===saleKey&&
  summary.saleNumber===number&&summary.amountCents===amount&&record.fbKey===key&&!record.anulado&&
  String(record.estado||'').toLowerCase()!=='anulado'&&
  receiptMatches(record,saleKey,number,amount);
 if(!linked()){
  if(live())root.notify?.('El cobro no coincide con la fila. Actualizá Cobranzas antes de abrir el recibo.');
  return;
 }
 let sale=null;
 if(saleKey&&!(Number(record.totalVenta)>0)){
  const {row:selected}=await reader.selection(saleKey);
  if(!linked()||selected.key!==saleKey||selected.number!==number||
   ['conversionId','presupuestoFbKey'].some(k=>record[k]&&selected[k]!==record[k]))return;
  // La venta sólo acredita el vínculo. El recibo conserva los importes históricos del pago.
  sale={fbKey:saleKey,id:number,...(selected.clientRecordKey?{clienteFbKey:selected.clientRecordKey}:{}),_svPagedCollectionRecord:true};
 }
 if(document.getElementById('cobro-recibo-visor'))return;
 root._cobroObservarContexto?.();
 root._ultimoPagoVigente=()=>root._ultimoPago===record&&root._ultimoPagoVenta===sale&&root._ultimoPagoId===key&&linked();
 root._ultimoPagoId=key;root._ultimoPago=record;root._ultimoPagoVenta=sale;
 return root.imprimirRecibo?.(undefined,[row.clientRecordKey,summary.clientRecordKey]);
}
async function action(kind,key,node){if(!active()||actions.has(key))return;const row=state?.rows.find(item=>item.key===key);if(!row)return;const context=capture();
 const saleKey=row.saleKey,site=root._histDomicilioSeleccionado,parent=root._histDomicilioRaiz,session=root._svOperacionesSesionEpoch;
 const current=()=>same(context,capture())&&active()&&session===root._svOperacionesSesionEpoch&&
  site===root._histDomicilioSeleccionado&&parent===root._histDomicilioRaiz;
 const signature=item=>JSON.stringify([state?.revision,item.key,item.saleKey,item.clientRecordKey,item.amountCents,
  item.amountUSD,item.currency,item.exchangeRate,item.revision,item._svReadRevision,item._svListRevision]);
 const originalPayment=kind==='annul'?signature(row):null;
 const canAnnul=()=>current()&&root.tienePermiso?.('cobranzas.anular')===true&&
  state?.rows.some(item=>item.key===key&&!item.cancelled&&signature(item)===originalPayment);
 node.disabled=true;node.setAttribute('aria-busy','true');const task=(async()=>{if(kind==='annul'){if(root.tienePermiso?.('cobranzas.anular')!==true)throw Error('No tenés permiso para anular cobros.');if(!row.saleKey)throw Error('Este cobro no tiene una venta identificada.');if(!await root.svConfirm('¿Anular este cobro? Quedará registrado como anulado en rojo.'))return;if(!canAnnul())return;const reason=await root.svPrompt('Motivo de la anulación (opcional):');if(reason==null||!canAnnul())return;
 const required=root.SISVENTAS_FUNCTIONS?.paymentReceiptViewVersion;
 if(required!==undefined&&(required!==1||root.SVFinancialCommands?.paymentReceiptViewVersion!==1))throw Error('No se pudo verificar el guardado seguro de cobros. Actualizá la aplicación antes de continuar.');
 annulling.set(key,context);paintAnnulButton(key,true);const result=await root.SVFinancialCommands.annul(key,saleKey,{motivo:reason,fecha:root.svFechaLocalISO()});if(!result)throw Error('Actualizá el guardado de cobros antes de anular.');if(!current()||root.tienePermiso?.('cobranzas.anular')!==true)return;root.notify?.('Cobro anulado · saldo actualizado');return refresh(true);}
 if(kind==='sale'){const full=await reader.detail('sales',row.saleKey);if(!current()||row.saleKey!==saleKey||!state?.rows.includes(row))return;root._svPagedCollectionSelected=null;const record={...full.record,fbKey:row.saleKey},at=(root.ventasList||[]).findIndex(item=>item.fbKey===record.fbKey);if(at<0)(root.ventasList||(root.ventasList=[])).push(record);else root.ventasList[at]=record;return root.irAVentaDesdeCobranza?.(record.id||record.fbKey,node);}
 if(kind==='receipt')return previewReceipt(row,node,current);
 const result=await reader.detail('payments',key);if(!same(context,capture()))return;root._svPagedPaymentDetail=result.record;
 if(kind==='document')return root.verOAdjuntarDocumentoCobro?.(key,result.summary.hasReceipt);
 })().catch(error=>{if(error.name!=='AbortError'&&(!['annul','receipt'].includes(kind)||current()))root.notify?.(error.message);}).finally(()=>{actions.delete(key);if(annulling.delete(key)&&sameActor(context,capture()))paintAnnulButton(key,false);if(node.isConnected){node.disabled=false;node.removeAttribute('aria-busy');}});actions.set(key,task);return task;}
function retire({keep=false}={}){watchGeneration++;presentation=null;paused=false;cancelPicker();clearTimeout(searchTimer);searchTimer=null;epoch++;selectionEpoch++;reader?.reset({retainPages:keep});stop?.();stop=null;observed=null;pending=null;metadata=null;metadataContext=null;state=null;if(claimed){root._svPagedPaymentDetail=null;root._svPagedCollectionSelected=null;document.getElementById('cob-drop')?.replaceChildren();}}
function leave(){if(!claimed)return;retire({keep:true});claimed=false;root.SVDataReadiness?.invalidate?.(['ventas','pagos']);}
function reset(){const owned=claimed;retire();claimed=false;bootSequence++;bootReady=false;enabled=false;bootTask=null;bootContext=null;bootTaskContext=null;reader=null;if(owned&&target())clear();}
root.SVCollectionsIndexedHost={start,ensure,render,refresh,searchCollection,metrics,active,groupKeys:group=>{if(!active())throw Error('Sin acceso a Cobranzas.');return reader.groupKeys(group);}};
root.SVCommercialPagesHost={...sales,canRetainView:page=>page==='cobranzas'?canRetainView(page):sales.canRetainView?.(page)===true,beforePage:id=>{if(claimed&&id!=='cobranzas')leave();return sales.beforePage?.(id);},get ready(){return target()?bootReady&&sameActor(bootContext,capture()):sales.ready;},activeRoute:()=>target()?active():sales.activeRoute(),start:resume=>target()?start(resume):sales.start(resume),ensure:force=>target()?ensure(force):sales.ensure(force),renderList:kind=>target()?render():sales.renderList(kind),paintSalesStats:()=>target()?metrics():sales.paintSalesStats(),searchCollection:value=>target()?searchCollection(value):false,refresh:()=>target()?refresh():sales.refresh(),financialState:()=>target()?null:sales.financialState()};
function resumeVisible(){if(active())return ensure();if(bootReady&&same(bootContext,capture())&&!enabled){root.fbCargarVentas?.();root.fbCargarPagos?.();}}
function bootVisible(){const context=capture(),task=start(resumeVisible),sequence=bootSequence;void task.catch(error=>{if(sequence===bootSequence&&same(context,capture())){text('cob-contador','No se pudo verificar el acceso a Cobranzas.');failSources(true);}});}
document.addEventListener('sisventas:page-changed',()=>{if(target()){if(bootReady&&sameActor(bootContext,capture())){if(active())ensure();}else if(allowed()&&!document.hidden)bootVisible();}else if(claimed)leave();});
function retireCollectionContext(event){
 const type=event.type;
 const reload=!!root._pagosListenerActivo;
 const keep=reload&&type==='sisventas:role-changed'&&root._svCobrosFuente?.();
 if(!keep){
  root._svCobrosFuente=null;
  const off=root._svPagosStop;
  root._svPagosStop=null;root._pagosListenerActivo=false;
  root._historialPagosCompleto=null;
  off?.();
 }
 root._svModeloVentasV3Cache=null;root._historialPagosActual=null;
 reset();
 if(reload&&!keep&&(type==='sisventas:permissions-changed'||type==='sisventas:role-changed')){
  const owner=capture();
  queueMicrotask(()=>{
   const now=capture();
   if(!root._pagosListenerActivo&&now.auth&&now.auth.uid===now.uid&&owner.auth===now.auth&&owner.uid===now.uid&&
      owner.db===now.db&&owner.url===now.url&&owner.session===now.session&&owner.role===now.role&&
      owner.permissionRevision===now.permissionRevision&&!now.viewing&&root.svPuedeLeerDominio?.('pagos')===true)
    root.fbCargarPagos?.();
  });
 }
 root._svBuscaCobro=null;root._svPagedCollectionSelected=null;root._svPagedPaymentDetail=null;
 root._svVueltaCobro=null;root._cobOrigenVentaId=null;
 const field=document.getElementById('cob-venta');
 if(field)delete field._svCobroOrigen;
 for(const id of ['cob-venta','cob-cliente','cob-total-venta','cob-ya-cobrado','cob-saldo','cob-nuevo-saldo','cob-monto','cob-ref','cob-obs','cob-documento','cob-buscador']){
  const input=document.getElementById(id);
  if(input){input.value='';if(input.dataset){delete input.dataset.saldoTotal;delete input.dataset.raw;}}
 }
 root.previewDocumentoCobro?.(null);
 text('cob-equivalente-ars','$0 ARS');text('cob-equivalente-detalle','Ingresá el monto recibido en dólares.');
 for(const id of ['cob-drop','cob-volver-venta']){
  const el=document.getElementById(id);if(!el)continue;
  if(id!=='cob-volver-venta')el.replaceChildren();
  el.style.display='none';
 }
 clear();
}
for(const name of ['session-ended','role-changed','permissions-changed','session-changed','database-changed'])
 document.addEventListener('sisventas:'+name,retireCollectionContext);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(claimed)pauseVisible();}else if(active())void resumeRetainedVisibility();else if(target()&&!bootReady&&allowed())bootVisible();});
document.addEventListener('sisventas:commercial-write-confirmed',()=>{if(active())void refresh(annulling.size>0);});
for(const event of ['offline','sisventas:connection-lost'])root.addEventListener?.(event,()=>{if(target()&&claimed){if(document.hidden){pauseVisible();return;}retire();clear();text('cob-contador','Sin conexión. No se pudieron verificar los cobros.');failSources(true);}});
for(const event of ['online','sisventas:connection-restored'])root.addEventListener?.(event,()=>{if(active()&&!document.hidden){if(paused)void resumeRetainedVisibility();else ensure();}});
})(window);
