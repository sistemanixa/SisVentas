'use strict';
const {XMLParser,XMLBuilder,XMLValidator}=require('fast-xml-parser');
const firma=require('./firma-nube.cjs');
const FE='https://servicios1.afip.gov.ar/wsfev1/service.asmx';
const AA='https://wsaa.afip.gov.ar/ws/services/LoginCms';
const NS='http://ar.gov.afip.dif.FEV1/';
const wsaa='http://wsaa.view.sua.dvadac.desein.afip.gov';
const parser=new XMLParser({removeNSPrefix:true,parseTagValue:false,trimValues:true});
const builder=new XMLBuilder();
function parse(s){
 if(s.length>2e6||/<!DOCTYPE|<!ENTITY/i.test(s)||XMLValidator.validate(s)!==true)throw Error('Respuesta XML inválida');
 return parser.parse(s);
}
function envelope(action,args){
 const ns=action==='loginCms'?wsaa:NS;
 return '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><'+action+' xmlns="'+ns+'">'+builder.build(args)+'</'+action+'></s:Body></s:Envelope>';
}
async function call(action,args){
 if(!['loginCms','FEParamGetPtosVenta','FECompUltimoAutorizado','FECAESolicitar','FECompConsultar'].includes(action))throw Error('Consulta no permitida');
 const login=action==='loginCms';
 const res=await (login?fetch:postFiscal)(login?AA:FE,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
  headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:'"'+(login?'':NS+action)+'"'},body:envelope(action,args)});
 const body=parse(await res.text()).Envelope?.Body;
 if(!res.ok||body?.Fault)throw Error('ARCA '+action+' HTTP '+res.status+' '+String(body?.Fault?.faultcode||'').slice(0,70));
 const result=body?.[action+'Response']?.[action+(login?'Return':'Result')];
 if(!result)throw Error('Sin respuesta válida de '+action);
 if(result.Errors)throw Error('ARCA '+action+' códigos '+[result.Errors.Err].flat().map(e=>Number(e.Code)).join(','));
 return result;
}
let pending,current,until=0,store;
function conectarSesion(db){store=db;}

async function ticket(){
 if(current&&until>Date.now()+5000)return current;
 if(!pending)pending=(async()=>{
  const ref=store?.ref('sv_arca_private/wsfe/'+firma.certificado().fingerprint256.replaceAll(':',''));
  if(ref){
    const cached=(await ref.get()).val();
    if(cached?.exp>Date.now()+5000&&cached?.credentials?.Token&&cached.credentials.Sign){
     until=cached.exp;current=cached.credentials;return current;
    }
  }
  const cms=await firma.solicitud();
  const ta=parse(await call('loginCms',{in0:cms})).loginTicketResponse;
  const exp=Date.parse(ta?.header?.expirationTime);
  if(!ta?.credentials?.token||!ta.credentials.sign||!(exp>Date.now()+120000))throw Error('Ticket no válido');
  until=exp;
  current={Token:ta.credentials.token,Sign:ta.credentials.sign};
  if(ref)await ref.set({credentials:current,exp});
  return current;
 })().finally(()=>{pending=null});
 return pending;
}
function identidad(){
 const crt=firma.certificado();
 const Cuit=crt.subject.match(/CUIT (\d{11})\b/)?.[1];
 if(!Cuit||!/^CN=sisventasnube$/im.test(crt.subject)||Date.parse(crt.validTo)<=Date.now()||Date.parse(crt.validFrom)>Date.now())throw Error('Certificado incorrecto');
 return {Cuit,vencimiento:new Date(crt.validTo).toLocaleDateString('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'})};
}
async function fe(action,args){
 const {Cuit}=identidad();
 return call(action,{Auth:{...await ticket(),Cuit},...args});
}
async function ultimo(tipo){
 const r=await fe('FECompUltimoAutorizado',{PtoVta:3,CbteTipo:tipo});
 if(+r.PtoVta!==3||+r.CbteTipo!==tipo||!/^\d+$/.test(r.CbteNro))throw Error('Respuesta inesperada');
 return Number(r.CbteNro);
}
async function estado(){
 const {Cuit:cuit,vencimiento}=identidad();
 const [r,A,B]=await Promise.all([fe('FEParamGetPtosVenta',{}),ultimo(1),ultimo(6)]);
 const conectado=[r.ResultGet?.PtoVenta].flat().some(p=>+p?.Nro===3&&p.Bloqueado==='N'&&(!p.FchBaja||p.FchBaja==='NULL')&&/^CAE\b/.test(p.EmisionTipo));
 return {cuit,vencimiento,ambiente:'produccion',conectado,ultimos:{1:A,6:B}};
}
async function consultar(data){
 const {tipos,iso}=require('./direct.cjs');
 const tipo=String(data.tipoComprobante).toUpperCase().trim(),CbteTipo=tipos[tipo],PtoVta=Number(data.puntoVenta),CbteNro=Number(data.numero);
 if(!Number.isInteger(CbteTipo)||!Number.isInteger(PtoVta)||PtoVta<1||PtoVta>99999||!Number.isInteger(CbteNro)||CbteNro<1||CbteNro>99999999)throw Error('Identificación inválida');
 const r=(await fe('FECompConsultar',{FeCompConsReq:{CbteTipo,CbteNro,PtoVta}})).ResultGet;
 if(r?.Resultado!=='A'||+r.PtoVta!==PtoVta||+r.CbteTipo!==CbteTipo||+r.CbteDesde!==CbteNro||+r.CbteHasta!==CbteNro||!/^\d{14}$/.test(r.CodAutorizacion))throw Error('No coincide');
 const cliente={documento_nro:r.DocNro,documento_tipo:({80:'CUIT',96:'DNI',99:'OTRO'})[r.DocTipo]||'',condicion_iva:({1:'RI',4:'E',5:'CF',6:'M',15:'IVNA'})[r.CondicionIVAReceptorId]||''};
 return {comprobante:{cliente,tipo,fecha:iso(r.CbteFch),punto_venta:PtoVta,numero:CbteNro,cae:r.CodAutorizacion,vencimiento_cae:iso(r.FchVto),neto:+r.ImpNeto,iva:+r.ImpIVA,total:+r.ImpTotal,moneda:r.MonId,cotizacion:+r.MonCotiz,detalle:[],soloCabecera:true}};
}
module.exports={conectarSesion,estado,ultimo,consultar,emitir:req=>{
 if(process.env.SV_ARCA_EMITIR!=='produccion')throw Error('Emisión desactivada');
 return fe('FECAESolicitar',{FeCAEReq:req});
}};

function postFiscal(url,{method,headers,signal,body}){
 return new Promise((resolve,reject)=>{
 const req=require('node:https').request(url,{method,headers:{...headers,'Content-Length':Buffer.byteLength(body)},signal,minVersion:'TLSv1.2',rejectUnauthorized:true,ciphers:'ECDHE-RSA-AES128-GCM-SHA256:ECDHE-RSA-AES256-GCM-SHA384:AES128-GCM-SHA256:AES256-GCM-SHA384'},res=>{
 let xml='';
 res.setEncoding('utf8');
 res.on('data',chunk=>{xml+=chunk;if(xml.length>2e6)res.destroy(Error('Respuesta excesiva'))});
 res.on('error',reject);
 res.on('end',()=>resolve({ok:res.statusCode===200,status:res.statusCode,text:async()=>xml}));
 });
 req.on('error',reject);req.end(body)
 })
}
