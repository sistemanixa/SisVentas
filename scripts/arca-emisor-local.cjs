'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
function fiscalLocal({folder,padron,host}){
 const cert=new crypto.X509Certificate(fs.readFileSync(path.join(folder,'../identidad-windows/SisVentasHomo.crt')));
 const cuit=cert.subject.match(/CUIT\s+(\d{11})/i)?.[1];
 const api=require(path.join(folder,'arca.cjs')).servicio(cuit);
 let pending;
 async function estado(){
  const base={ambiente:'homologacion',cuit,vencimiento:new Date(cert.validTo).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})};
  try{
   if(Date.now()>=Date.parse(cert.validTo)||Date.now()<Date.parse(cert.validFrom))throw Error();
   let r;
   try{r=await api.puntos();}
   catch(error){
    if(error.message!=='ARCA FEParamGetPtosVenta códigos 602')throw error;
    const ultimo=await api.ultimo(3,1);
    if(Number(ultimo.PtoVta)!==3||Number(ultimo.CbteTipo)!==1||!/^\d+$/.test(String(ultimo.CbteNro)))throw error;
    return {...base,conectado:true,numeracion:true,puntos:[]};
   }
   const puntos=[r.ResultGet?.PtoVenta].flat().filter(p=>p?.Bloqueado==='N'&&!p.FchBaja&&Number(p.Nro)>0).map(p=>String(p.Nro).padStart(5,'0'));
   return {...base,conectado:true,puntos};
  }catch{return {...base,conectado:false,puntos:[]}}
 }
 return async function handle(req,res){
  function send(code,obj){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'});res.end(JSON.stringify(obj));}
  if(req.method!=='POST'||req.headers.host!==host||req.headers.origin!=='http://'+host||req.socket.remoteAddress!=='127.0.0.1'||req.headers['content-type']!=='application/json'||req.headers['x-sv-padron']!=='1')return send(403,{});
  try{
   let body='';for await(const chunk of req){body+=chunk;if(body.length>64)return send(400,{})}
   if(JSON.parse(body).cuit!==cuit)return send(409,{});
   if(req.url==='/local/arca/consulta')return send(200,padron.lookup(cuit));
   if(req.url!=='/local/arca/estado')return send(404,{});
   if(!pending)pending=estado().finally(()=>{pending=null});
   send(200,await pending);
  }catch{send(503,{})}
 };
}
module.exports=fiscalLocal;