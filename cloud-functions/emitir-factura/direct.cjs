'use strict';
const {solicitud}=require('./comprobante.cjs');
const tipos={'FACTURA A':1,'FACTURA B':6,'NOTA DE CREDITO A':3,'NOTA DE CREDITO B':8};
function fail(message){throw Object.assign(Error(message),{statusCode:422})}
function iso(v){return String(v).replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3')}
function validar(r,req){
 const h=r.FeCabResp,d=r.FeDetResp?.FECAEDetResponse,x=req.FeDetReq.FECAEDetRequest;
 if(!h||!d||+h.PtoVta!==req.FeCabReq.PtoVta||+h.CbteTipo!==req.FeCabReq.CbteTipo||+d.CbteDesde!==x.CbteDesde||+d.CbteHasta!==x.CbteHasta||+d.DocTipo!==x.DocTipo||+d.DocNro!==x.DocNro||d.CbteFch!==x.CbteFch)throw Error('Respuesta no coincidente');
 const avisos=[d.Observaciones?.Obs].flat().filter(Boolean).map(o=>({codigo:String(o.Code),mensaje:String(o.Msg).slice(0,500)}));
 if(h.Resultado==='R'&&d.Resultado==='R'&&!d.CAE)return {rechazo:true,avisos};
 if(h.Resultado!=='A'||d.Resultado!=='A'||!/^\d{14}$/.test(d.CAE)||!/^\d{8}$/.test(d.CAEFchVto))throw Error('Sin confirmación');
 return {cae:d.CAE,vencimiento:iso(d.CAEFchVto),avisos};
}
async function emitir({db,bridge,api,data,body,prep,actor,enabled}){
 if(!enabled)fail('Emisión de producción desactivada.');
 const f=body.comprobante,tipo=tipos[f.tipo],pv=Number(f.punto_venta);
 if(!tipo||pv!==3)fail('Revisá la clase y el punto de venta habilitado.');
 const concepto=Number(data.concepto);
 const params={concepto,desde:f.fecha,hasta:f.fecha,vencimiento:f.vencimiento};
 function build(numero){try{return solicitud(body,prep,{...params,numero})}catch(e){fail(e.message)}}
 const started=Date.now(),phases={};
 const claim=await bridge.begin({data,provider:body,uid:actor.uid,usuario:actor.email||actor.uid});
 if(!claim.dispatch)return claim.result;
 phases.preparacionMs=Date.now()-started;
 const job=claim.job;
 let phase='conexion';
 let sent=false,n;
 try{
  build(1);
  const estado=await api.estado();
  if(!estado.conectado)fail('Punto 00003 no disponible.');
  phase='configuracion';
  const empresa=(await db.ref('sisventas/config/empresa').get()).val();
  const info=empresa?.fiscal;
  if(!estado.cuit||estado.cuit!==String(empresa?.cuit||'').replace(/\D/g,'')||info?.cuit!==estado.cuit||!info.razon||info.iva!=='Responsable inscripto'||!info.iibb||!info.inicio||!(info.domicilio||empresa.dir))fail('Revisá CUIT, domicilio y datos fiscales del emisor en Configuración.');
  const emisor={cuit:estado.cuit,razon:info.razon,dir:info.domicilio||empresa.dir,iva:info.iva,iibb:info.iibb,inicio:info.inicio};
  phase='numeracion';
  n=estado.ultimos[tipo]??await api.ultimo(tipo);
  const req=build(n+1);
  phase='reserva';
  const arca={pv,tipo,numero:n+1,fecha:f.fecha,concepto,total:prep.total};
  if(!await bridge.reserve(job,arca))throw Object.assign(Error('Otra solicitud ya tomó esta emisión. Verificá su estado antes de continuar.'),{statusCode:409});
  phases.reservaMs=Date.now()-started-phases.preparacionMs;
  const dispatchAt=Date.now();
  sent=true;
  const respuesta=validar(await api.emitir(req),req);
  phases.arcaMs=Date.now()-dispatchAt;
  if(respuesta.rechazo){
   await bridge.rejected({...job,arca});
   fail('ARCA rechazó el comprobante. '+respuesta.avisos.map(o=>o.codigo+' '+o.mensaje).join(' '));
  }
  const {cae,vencimiento,avisos}=respuesta,numero=String(pv).padStart(5,'0')+'-'+String(n+1).padStart(8,'0');
  const {neto,total}=prep,iva=Math.round((total-neto)*100)/100;
  const datos_fiscales={comprobante:{cae,numero:n+1,punto_venta:pv},cliente:body.cliente,tipo:f.tipo,punto_venta:pv,numero:n+1,fecha:f.fecha,cae,vencimiento_cae:vencimiento,neto,iva,total,concepto,observaciones:avisos,
    detalle:prep.detalle.map(({producto:p,cantidad})=>({codigo:p.codigo,descripcion:p.descripcion,cantidad,precio_unitario:p.precio_unitario_sin_iva,precio_total:Math.round(cantidad*p.precio_unitario_sin_iva*100)/100,alicuota:p.alicuota}))};
  const result={emisor,fuente:'arca',ambiente:'produccion',cae,cae_vencimiento:vencimiento,vencimiento_cae:vencimiento,numero,numero_comprobante:numero,numeroComprobante:numero,nroComprobante:numero,punto_venta:pv,puntoVenta:pv,tipo:f.tipo,tipoComprobante:f.tipo,fecha:f.fecha,neto,neto_gravado:neto,iva,importe_iva:iva,importe_total:total,importeTotal:total,totalFiscal:total,totalFiscalEsperado:total,totalComercialAlEmitir:Number(data.venta.totalComercialAlEmitir||0),contratoIntegridadFiscal:'v2',integridadFiscalCompleta:true,estadoIntegridadFiscal:'completa',datos_fiscales};
  const linkAt=Date.now();
  try{return await bridge.complete(job,result)}catch{return {...result,gestionFiscalServidor:true,emisionOperacionId:job.operationId,persistenciaPendiente:true,vinculacionDisponible:false}}finally{console.log(JSON.stringify({evento:"tiempos-fiscales",tipo,...phases,guardadoMs:Date.now()-linkAt}))}
 }catch(e){
  if(!sent){
   console.warn('[Fiscal] Sin envío de comprobante',phase);
   if(e.statusCode===409)throw e;
  }
  if(e.statusCode===422)throw e;
  throw Object.assign(Error(sent?'Resultado pendiente. No vuelvas a emitir. Verificá en ARCA el número '+(n+1):('No se envió el comprobante a ARCA. '+({conexion:'Falló la consulta de conexión.',configuracion:'No se pudo leer la configuración fiscal.',numeracion:'No se pudo verificar la numeración.',reserva:'Revisá el estado de la reserva antes de reintentar.'})[phase])),{statusCode:409});
 }
}
module.exports={emitir,validar,tipos,iso};
