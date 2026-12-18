'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const Fiscal=require('./fiscal-contract.cjs');
const copy=value=>value==null?null:structuredClone(value);
const fail=(statusCode,message,code)=>Object.assign(Error(message),{statusCode,code});
function canonical(value){if(value==null)return 'null';if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(typeof value==='object')return '{'+Object.keys(value).filter(key=>value[key]!==undefined).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';return JSON.stringify(value);}
const hash=value=>crypto.createHash('sha256').update(canonical(value)).digest('hex');
function saleKey(value){if(typeof value!=='string'||!value||Buffer.byteLength(value)>768||/[.#$\[\]\/\x00-\x1f\x7f]/.test(value))throw fail(400,'Guardá la venta antes de emitir su comprobante');return value;}
const round=value=>Math.round((Number(value)+Number.EPSILON)*100)/100;
function fiscalType(value){const text=String(value||'').toUpperCase().replace(/\s+/g,' ').trim();return {'1':'FACTURA A','6':'FACTURA B','11':'FACTURA C','3':'NOTA DE CREDITO A','8':'NOTA DE CREDITO B','13':'NOTA DE CREDITO C'}[text.replace(/^0+/,'')]||text;}
function receptorIvaV4(){
 const norm=v=>String(v??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ');
 const aliases=new Map([['RESPONSABLE INSCRIPTO','RI'],['IVA RESPONSABLE INSCRIPTO','RI'],['MONOTRIBUTO','M'],['MONOTRIBUTISTA','M'],['RESPONSABLE MONOTRIBUTO','M'],['CONSUMIDOR FINAL','CF'],['IVA EXENTO','E'],['EXENTO','E'],['IVA SUJETO EXENTO','E'],['NO ALCANZADO','IVNA'],['IVA NO ALCANZADO','IVNA']]);
 const labels=new Map([['RI','Responsable inscripto'],['M','Monotributista'],['CF','Consumidor final'],['E','Exento'],['IVNA','IVA no alcanzado']]);
 const code=v=>aliases.get(norm(v))||(labels.has(norm(v))?norm(v):'');
 const digits=v=>String(v??'').replace(/\D/g,'');
 const error=message=>{throw Object.assign(new Error(message),{statusCode:409});};
 function key(sale){
  const ids=[...new Set([sale.clienteFbKey,sale.clienteKey,sale.fbKeyCliente].filter(Boolean).map(String))];
  if(ids.length>1||ids.some(k=>!/^[-a-zA-Z0-9_]{1,128}$/.test(k)||['constructor','prototype','__proto__'].includes(k)))error('Revisá el vínculo fiscal de la venta.');
  return ids[0]||'';
 }
 function checked(id){
  if(typeof id!=='string'||!id||key({clienteKey:id})!==id)error('Revisá la referencia del cliente.');
  return id;
 }
 function owner(sale,site,index,group){
  const id=key(sale);
  if(!site||site.activo===false||site.fbKey&&site.fbKey!==id||sale.domicilioFbKey&&sale.domicilioFbKey!==id)error('Revisá el domicilio de la venta.');
  let primary=site.clientePrincipalFbKey||id;
  if(index){
   const siteRecord=group?.sedes?.[index.sedeKey];
   if(group?.esquema!==1||!Array.isArray(group.legacyFbKeys)||!group.legacyFbKeys.includes(id)||
      !group.legacyFbKeys.includes(group.principalLegacyFbKey)||siteRecord?.legacyFbKey!==id||siteRecord.activo===false||
      site.clientePrincipalFbKey&&site.clientePrincipalFbKey!==group.principalLegacyFbKey)
    error('Revisá el titular y el domicilio agrupado.');
   primary=group.principalLegacyFbKey;
  }
  const ref=sale.clientePrincipalKey;
  if(ref&&ref!==id&&ref!==primary&&ref!==index?.clienteKey)error('Cambió el titular del domicilio.');
  return checked(primary);
 }
 function fiscalSale(sale,site,primary,client){
  if(!client||client.activo===false||client.clientePrincipalFbKey||client.fbKey&&client.fbKey!==primary)error('Revisá la ficha del titular.');
  const result=resolve({...sale,clienteFbKey:primary,clienteKey:primary,fbKeyCliente:primary},client);
  const siteCodes=[site.condicionImpositiva,site.condicionIva,site.condicionIVA].filter(Boolean);
  if(site!==client&&(siteCodes.some(v=>code(v)!==result.code)||[site.cuit,site.CUIT,site.cuitDni,site.documentoFiscal,site.dniFiscal].some(v=>v&&digits(v)!==result.cuit)))
   error('Los datos fiscales del domicilio y el titular no coinciden.');
  return result;
 }
 function documentType(v){
  const t=norm(v);
  return ({'CUIT (80)':'CUIT','DNI (96)':'DNI','OTRO (99)':'OTRO'})[t]||t;
 }
 function resolve(sale,client){
  const id=key(sale);
  if(!id){
   if(norm(sale.cliente)==='CONSUMIDOR FINAL'&&![sale.clienteId,sale.idCliente,sale.clientePrincipalKey,sale.domicilioFbKey,sale.clienteCuit,sale.cuitCliente,sale.cuit].some(Boolean))
    return {id:'',code:'CF',label:labels.get('CF'),type:'FACTURA B',cuit:'',nombre:'Consumidor Final'};
   error('Vinculá la venta con la ficha del cliente antes de facturar.');
  }
  if(!client||client.fbKey&&client.fbKey!==id)error('Falta la ficha vinculada a la venta. Actualizá Clientes.');
  const conditions=[client.condicionImpositiva,client.condicionIva,client.condicionIVA].filter(Boolean).map(code);
  const fiscal=conditions[0];
  if(conditions.some(c=>c!==fiscal))error('Revisá las condiciones de IVA contradictorias del cliente.');
  if(!fiscal)error('Completá la condición frente al IVA en Clientes antes de facturar.');
  const documents=[client.cuit,client.CUIT,client.cuitDni,client.documentoFiscal,client.dniFiscal].filter(Boolean).map(digits);
  const cuit=documents[0]||'';
  if(documents.some(d=>!d||d!==cuit))error('Revisá los documentos fiscales contradictorios del cliente.');
  const nombre=String(client.razonSocial||client.razon_social||'').trim();
  if(fiscal!=='CF'&&(!/^\d{11}$/.test(cuit)||!nombre))error('Completá el CUIT y el nombre fiscal en Clientes.');
  if(cuit&&!/^(?:[0-9]{7,8}|[0-9]{11})$/.test(cuit))error('Revisá el documento fiscal.');
  if(cuit&&cuit.length===11){
   const n=11-[5,4,3,2,7,6,5,4,3,2].reduce((s,w,i)=>s+w*Number(cuit[i]),0)%11;
   if((n===11?0:n===10?9:n)!==Number(cuit[10]))error('Revisá el CUIT del cliente.');
  }
  if([sale.clienteCuit,sale.cuitCliente].some(v=>v&&digits(v)!==cuit))error('El CUIT de la venta no coincide con el cliente. Revisá el vínculo.');
  return {id,code:fiscal,label:labels.get(fiscal),type:['RI','M'].includes(fiscal)?'FACTURA A':'FACTURA B',cuit,nombre};
 }
 function validate(sale,info,data,provider){
  const receptor=provider.cliente;
  if(!receptor)error('Falta el receptor fiscal.');
  let actual;
  if(data.esNotaCredito){
   const original=sale.factura?.datos_fiscales?.cliente;
   actual=code(original?.condicion_iva_operacion||original?.condicion_iva);
   if(!actual)error('Verificá la condición de IVA del comprobante original antes de emitir la nota de crédito.');
   if(digits(original.documento_nro)!==digits(receptor.documento_nro)||documentType(original.documento_tipo)!==documentType(receptor.documento_tipo))error('El receptor no coincide con el comprobante original.');
   if(original.razon_social)receptor.razon_social=original.razon_social;
  }else{

   actual=info.code;
   if(data.tipoComprobante!=='FACTURA C'&&info.type!==data.tipoComprobante)error('La condición de IVA requiere '+info.type+'. Revisá la venta.');
   if(info.cuit.length===11&&(receptor.documento_tipo!=='CUIT'||digits(receptor.documento_nro)!==info.cuit||norm(receptor.razon_social)!==norm(info.nombre)))error('El receptor fiscal cambió. Volvé a abrir la venta.');
   if(info.cuit.length!==11&&(info.cuit?receptor.documento_tipo!=='DNI'||digits(receptor.documento_nro)!==info.cuit:receptor.documento_tipo!=='OTRO'||String(receptor.documento_nro)!=='0'))error('El documento no coincide con la ficha.');
  }
  if(receptor.condicion_iva!==actual||receptor.condicion_iva_operacion!==actual)error('La condición de IVA cambió. Volvé a abrir el comprobante.');
 }
 return {key,checked,owner,fiscalSale,documentType,resolve,validate,code,label:v=>labels.get(code(v))||''};
}
const iva=receptorIvaV4();
function validateFiscalSource(sale,data,provider){
 let expected;
 try{
  if(data.esNotaCredito){
   const original=sale.factura?.datos_fiscales;
   if(!original?.cae||!Array.isArray(original.detalle)||!original.detalle.length||!(Number(original.total)>0))throw Error('Actualizá la información fiscal de la factura original');
   const associated=data.comprobante_asociado||{},number=String(original.numero||sale.factura?.numero||'').split('-').pop();
   if(fiscalType(associated.tipo)!==fiscalType(original.tipo||sale.factura.tipo)||Number(associated.punto_venta)!==Number(original.punto_venta||sale.factura.punto_venta||sale.factura.puntoVenta)||Number(associated.numero)!==Number(number))throw Error('La factura asociada cambió');
   if(String(original.cae)!==String(sale.factura.cae)||data.tipoComprobante!==fiscalType(original.tipo||sale.factura.tipo).replace(/^FACTURA /,'NOTA DE CREDITO '))throw Error('La nota no corresponde a la factura.');
   expected=Fiscal.prepararVentaParaNotaCredito(sale,original);
  }else expected=Fiscal.prepararVentaParaFacturacion(sale,data.tipoComprobante).venta;
 }catch(error){throw fail(409,'La venta o su información fiscal cambió. Actualizá la pantalla antes de emitir. '+error.message);}
 const projected=(items,source)=>items.map(item=>source?{cantidad:Number(item.qty||item.cantidad),codigo:String(item.cod||item.codigo||''),descripcion:String(item.desc||item.descripcion||'Producto'),neto:round(item.precioUnitarioSinIvaFiscal)}:{cantidad:Number(item.cantidad),codigo:String(item.producto?.codigo||''),descripcion:String(item.producto?.descripcion||'Producto'),neto:round(item.producto?.precio_unitario_sin_iva)});
 const expectedDetail=projected(expected.items||[],true),actualDetail=projected(provider.comprobante?.detalle||[],false);
 if(canonical(expectedDetail)!==canonical(actualDetail)||round(expected.totalFiscalEsperado)!==round(provider.comprobante?.total))throw fail(409,'La venta cambió desde que abriste la facturación. Actualizá la pantalla; no se emitió el comprobante.');
}
function fiscalContract(data,provider,cycle){
 const c=provider.comprobante||{};
 return {ventaKey:saleKey(data.venta?.fbKey),clase:data.esNotaCredito?'nota_credito':'factura',ciclo:cycle,cliente:provider.cliente||{},comprobante:{tipo:c.tipo,punto_venta:c.punto_venta,moneda:c.moneda,cotizacion:c.cotizacion,rubro:c.rubro,rubro_grupo_contable:c.rubro_grupo_contable,total:c.total,detalle:c.detalle,asociados:c.comprobantes_asociados||[]}};
}
function createFiscalLaborBridge({db,guard,preload=null,now=Date.now,uuid=crypto.randomUUID}){
 if(!db||!guard)throw Error('Falta la coordinación fiscal');
 const actor=operation=>({uid:'sv-labor-service',mode:'server',operation,requiresClientHistory:guard.clientHistory===true});
 const jobRef=id=>{if(!/^[a-f0-9]{64}$/.test(id||''))throw fail(400,'Referencia fiscal inválida');return db.ref('sv_fiscal_emissions/'+id);};
 async function attachment(job,result){
  const key=saleKey(job.ventaKey),salePath='sisventas/ventas/'+key;
  await guard.run({...actor('fiscal-attachment'),input:{operationId:job.operationId,ventaKey:key,cae:result.cae}},async scope=>{
   const sale=await scope.get(salePath);if(!sale)throw fail(409,'La venta ya no está disponible. El comprobante fiscal se conserva.');
   const existing=sale.emisionesFiscales?.[job.operationId];
   if(existing){if(String(existing.cae||existing.resultado?.cae||'')!==String(result.cae||''))throw fail(409,'La referencia fiscal tiene otro comprobante');return;}
   const currentCae=String(sale.factura?.cae||'');
   if(job.clase==='nota_credito'){
    if(currentCae!==job.facturaAnteriorCae)throw fail(409,'La factura original cambió. El comprobante autorizado se conserva.');
    if(sale.notaCredito?.cae&&String(sale.notaCredito.cae)!==String(result.cae))throw fail(409,'La venta ya tiene otra nota de crédito');
   }else if(currentCae&&currentCae!==String(result.cae||'')&&currentCae!==job.facturaAnteriorCae)throw fail(409,'La venta ya tiene otra factura. El comprobante autorizado se conserva.');
   if(job.clase==='factura'&&job.facturaAnteriorCae&&currentCae===job.facturaAnteriorCae&&!sale.facturaAnulada&&!sale.notaCredito?.cae)throw fail(409,'La factura anterior ya no figura anulada. El comprobante autorizado se conserva.');
   // En el mismo guard, raw() comparte las promesas de lectura con las proyecciones.
   // Nunca reutilizar estos datos entre solicitudes ni en las comprobaciones finales.
   if(preload?.commercialPages){
    const paths=['sv_labor_config','sv_commercial_pages_config','sv_commercial_pages/v1/coverage','sv_commercial_pages/v1/records/sales/'+key];
    if(preload.clientAccounts)paths.push('sv_client_accounts_config','sv_client_accounts/v1/coverage/all');
    if(preload.relations)paths.push('sv_sale_delete_relations/config');
    const batch=await Promise.allSettled(paths.map(path=>scope.get(path)));
    const failed=batch.find(item=>item.status==='rejected');if(failed)throw failed.reason;
   }
   const updates={};
   updates[salePath+'/emisionesFiscales/'+job.operationId]={clase:job.clase,cae:String(result.cae||''),registradoTs:now(),usuario:job.usuario||'',uid:job.uid||''};
   if(job.clase==='nota_credito'){
    updates[salePath+'/notaCredito']=copy(result);updates[salePath+'/facturaAnulada']=true;updates[salePath+'/fechaAnulacionFiscal']=result.fecha||'';updates[salePath+'/facturaAnuladaPor']=job.usuario||'';
   }else{
    updates[salePath+'/factura']=copy(result);
    if(job.facturaAnteriorCae&&currentCae===job.facturaAnteriorCae){
     const history=Array.isArray(sale.historialFiscal)?sale.historialFiscal.slice():[];
     if(!history.some(item=>item?.factura?.cae===job.facturaAnteriorCae&&item?.notaCredito?.cae===sale.notaCredito?.cae))history.push({fecha:result.fecha||'',tipo:'factura_anulada',factura:copy(sale.factura),notaCredito:copy(sale.notaCredito),detalle:'Factura anterior anulada y reemplazada por una nueva emisión'});
     updates[salePath+'/historialFiscal']=history;
     for(const field of ['facturaAnulada','fechaAnulacionFiscal','facturaAnuladaPor','notaCredito'])updates[salePath+'/'+field]=null;
     updates[salePath+'/idNotaCredito']='';
    }
   }
   const audit=Array.isArray(sale.audit)?sale.audit.slice():[];
   if(!audit.some(item=>item?.emisionFiscalId===job.operationId))audit.push({fecha:result.fecha||'',usuario:job.usuario||'',accion:job.clase==='nota_credito'?'Nota de crédito emitida':'Factura emitida',emisionFiscalId:job.operationId});
   updates[salePath+'/audit']=audit;await scope.update(updates);
  });
 }
 async function response(job,result,durable=true){
  let pending=false;try{await attachment(job,result);}catch(_){pending=true;}
  return {...copy(result),gestionFiscalServidor:true,emisionOperacionId:job.operationId,persistenciaPendiente:pending,vinculacionDisponible:pending&&durable};
 }
 async function begin({data,provider,uid='',usuario=''}){
  data=Fiscal.normalizarSolicitudEmisionFiscal(data,true);
  if(provider.comprobante?.tipo!==data.tipoComprobante)throw fail(400,'El tipo del comprobante fiscal no coincide con la operación.');
  const key=saleKey(data.venta?.fbKey),salePath='sisventas/ventas/'+key;let sale,cycle,operationId,authorized,previous;
  // El fence de preflight no abarca la llamada externa. Si el circuito no está
  // listo o está en revisión, no se contacta al proveedor fiscal.
  await guard.run({...actor('fiscal-preflight'),input:{ventaKey:key}},async scope=>{
   sale=await scope.get(salePath);if(!sale)throw fail(404,'La venta ya no está disponible');
   const prior=String(sale.factura?.cae||''),kind=data.esNotaCredito?'nota_credito':'factura';
   const existing=kind==='factura'&&prior&&!sale.facturaAnulada&&!sale.notaCredito?.cae||kind==='nota_credito'&&sale.notaCredito?.cae;
   cycle=kind==='nota_credito'?{facturaCae:prior}:{facturaAnteriorCae:prior,notaCreditoCae:String(sale.notaCredito?.cae||'')};
   operationId=hash({ventaKey:key,clase:kind,ciclo:cycle});
   const job=existing?null:await scope.get('sv_fiscal_emissions/'+operationId);
   previous=job;
   // complete() never replaces an authorized result; rejected() requires no result.
   // Keep this snapshot within one request. Attachment still checks the current sale.
   if(job?.estado==='autorizada'&&job.resultado?.cae&&job.operationId===operationId&&
      job.ventaKey===key&&job.clase===kind&&job.facturaAnteriorCae===prior&&job.uid===uid)
    authorized=job;
   if(!existing&&(!job||job.estado==='rechazada')){
    if(String(sale.id||'')!==String(data.venta.id||'')||String(sale.conversionId||'')!==String(data.venta.conversionId||''))throw fail(409,'La venta cambió. Volvé a abrir el comprobante.');
    validateFiscalSource(sale,data,provider);
    const receptorKey=data.esNotaCredito?'':iva.key(sale);
    if(!data.esNotaCredito&&iva.key(data.venta)!==receptorKey)throw Object.assign(Error('El cliente de la venta cambió.'),{statusCode:409});
    let info;
    if(receptorKey){
     const pair=await Promise.allSettled(['sisventas/clientes/','sisventas/clientes_unificados_indice/'].map(root=>scope.get(root+receptorKey)));
     const error=pair.find(item=>item.status==='rejected');if(error)throw error.reason;
     const [site,index]=pair.map(item=>item.value);
     const group=index?await scope.get('sisventas/clientes_unificados/'+iva.checked(index.clienteKey)):null;
     const primary=iva.owner(sale,site,index,group);
     const client=primary===receptorKey?site:await scope.get('sisventas/clientes/'+primary);
     info=iva.fiscalSale(sale,site,primary,client);
    }else if(!data.esNotaCredito)info=iva.resolve(sale);
    iva.validate(sale,info,data,provider);
   }
   // El recibo guarda únicamente el ack. La venta queda en memoria de esta
   // solicitud y nunca se duplica dentro de sv_labor_receipts.
   return {ready:true};
  });
  if(!sale)throw fail(404,'La venta ya no está disponible');
  const prior=String(sale.factura?.cae||''),kind=data.esNotaCredito?'nota_credito':'factura';
  if(kind==='factura'&&prior&&!sale.facturaAnulada&&!sale.notaCredito?.cae)return {dispatch:false,result:{...copy(sale.factura),gestionFiscalServidor:true,persistenciaPendiente:false,reutilizada:true}};
  if(kind==='nota_credito'&&!prior)throw fail(409,'La factura original todavía no está vinculada a la venta');
  if(kind==='nota_credito'&&sale.notaCredito?.cae)return {dispatch:false,result:{...copy(sale.notaCredito),gestionFiscalServidor:true,persistenciaPendiente:false,reutilizada:true}};
  const contractHash=hash(fiscalContract(data,provider,cycle));
  if(authorized?.contractHash===contractHash)return {dispatch:false,result:await response(authorized,authorized.resultado)};
  if(previous&&(previous.estado!=='rechazada'||previous.resultado)){
   if(previous.estado==='despachada'&&!previous.arca&&!previous.resultado)
    throw fail(409,'El intento anterior quedó sin número reservado ni CAE registrado. Se requiere revisión. No se envió una nueva solicitud.','SV_FISCAL_LEGACY');
   throw fail(409,'Esta emisión está pendiente de verificación. No vuelvas a emitirla; revisá el comprobante original.','SV_FISCAL_PENDING');
  }
  // Solo preparar en memoria. La primera escritura incluirá la numeración.
  return {dispatch:true,job:{operationId,ventaKey:key,clase:kind,facturaAnteriorCae:prior,contractHash,claim:uuid(),uid,usuario,creadoTs:now()}};
 }
 // Mantener la escucha hasta el fin de la transacción. Con la caché fría
 // Firebase puede entregar null y devolver undefined aborta sin consultar al servidor.
 async function updateJob(job,update){
  const ref=jobRef(job.operationId);
  if(typeof ref.on!=='function')return ref.transaction(update);
  let listener;
  try{
   await new Promise((resolve,reject)=>{
    listener=()=>resolve();
    ref.on('value',listener,reject);
   });
   return await ref.transaction(update);
  }finally{ref.off('value',listener)}
 }
 async function reserve(job,arca){
  if(!Number.isSafeInteger(arca?.numero)||arca.numero<1)return false;
  const saved=await jobRef(job.operationId).transaction(old=>
   !old||(old.estado==='rechazada'&&!old.resultado&&old.claim!==job.claim)
    ?{...job,estado:'despachada',arca}:undefined);
  return saved.committed&&saved.snapshot.val()?.claim===job.claim;
 }
 async function rejected(job){
  if(!job.arca)return;
  await updateJob(job,old=>old?.claim===job.claim&&!old.resultado&&old.estado==='despachada'&&canonical(old.arca)===canonical(job.arca)
   ?{...old,estado:'rechazada',actualizadoTs:now()}:undefined);
 }
 async function complete(job,result){
  let durable=false;
  for(let attempt=0;attempt<2&&!durable;attempt++)try{
   const saved=await updateJob(job,old=>{
    if(old?.resultado){if(canonical(old.resultado)!==canonical(result))throw fail(409,'La emisión ya conserva otro resultado fiscal');return;}
    if(old?.claim!==job.claim)throw fail(409,'La reserva fiscal cambió');
    return {...old,estado:'autorizada',resultado:copy(result),autorizadoTs:now()};
   });
   durable=saved.committed||canonical(saved.snapshot?.val?.()?.resultado)===canonical(result);
  }catch(_){/* Sólo se repite el guardado del resultado; nunca la emisión. */}
  return response(job,result,durable);
 }
 async function resume(operationId,authorize=async()=>{}){
  const job=(await jobRef(operationId).get()).val();
  if(!job?.resultado)throw fail(409,'La emisión requiere verificación fiscal. Conservá su CAE y no vuelvas a emitirla.','SV_FISCAL_PENDING');
  await authorize(job);
  return response(job,job.resultado);
 }
 return {begin,reserve,complete,rejected,resume};
}
function runtime(admin){
 const commercialPages=process.env.COMMERCIAL_PAGES_ENABLED==='true',clientAccounts=process.env.CLIENT_ACCOUNTS_ENABLED==='true',clientHistory=process.env.CLIENT_HISTORY_ENABLED==='true';
 if(clientAccounts&&!commercialPages||clientHistory&&(!clientAccounts||!commercialPages))throw Error('Las cuentas y el historial fiscal requieren coordinación comercial emparejada.');
 const vendored=fs.existsSync(path.join(__dirname,'vendor/labor/manifest.json'));
 const guardModule=vendored?require('./vendor/labor/labor-guard'):require('../../cotizador/labor-guard');
 const storeModule=vendored?require('./vendor/labor/labor-rtdb-store'):require('../../cotizador/labor-rtdb-store');
 const app=admin.app(),credential=app.options.credential||admin.credential.applicationDefault();
 const store=storeModule.createLaborRtdbStore({databaseURL:app.options.databaseURL,accessToken:async()=>(await credential.getAccessToken()).access_token});
 return createFiscalLaborBridge({db:admin.database(),preload:{commercialPages,clientAccounts,relations:process.env.SALE_DELETE_RELATIONS_ENABLED==='true'},guard:guardModule.createLaborGuard({store,readOnly:process.env.LABOR_SCOPED_READ_ONLY==='true',commercialPages,clientAccounts,clientHistory,saleFinancialDependencies:process.env.SALE_FINANCIAL_DEPENDENCIES_ENABLED==='true',saleDeleteRelations:process.env.SALE_DELETE_RELATIONS_ENABLED==='true'})});
}
module.exports={createFiscalLaborBridge,runtime,fiscalContract,validateFiscalSource,canonical,hash};
