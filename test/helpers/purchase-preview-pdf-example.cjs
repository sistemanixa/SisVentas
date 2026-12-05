'use strict';

const {createHash}=require('node:crypto');
const pdf=require('./purchase-example-pdf.cjs');

// Only this generated file is a valid demonstration input.
function data(){
 const bytes=pdf();
 return {
  name:'cotizacion-ficticia-p1.pdf',code:'P1',provider:'Proveedor ficticio',currency:'ARS',unit:12,quantity:1,
  mediaType:'application/pdf',base64:bytes.toString('base64'),
  sha256:createHash('sha256').update(bytes).digest('hex')
 };
}

// Serialized into the loopback fixture. It uses no production auth or network.
function install(example, root=window, doc=document){
 if(!example)return;
 const prior=root.fetch;
 const endpoint='/demo-purchase-pdf';
 root.SV_IA_ENDPOINT=endpoint;
 root.SVServiceAuth={...root.SVServiceAuth,headers:async headers=>headers};
 const header=doc.querySelector('header');
 header.textContent='Datos ficticios · PDF de ejemplo, sin IA';
 const download=doc.createElement('a');
 download.textContent='Descargar PDF de ejemplo · P1 en ARS';
 download.className='btn';
 download.href='data:'+example.mediaType+';base64,'+example.base64;
 download.download=example.name;
 header.appendChild(download);
 root.fetch=async function(input,options){
  if(String(input)!==endpoint+'/purchase-import')return prior.call(this,input,options);
  if(options?.method!=='POST')throw Error('La demostración requiere el lector de comprobantes.');
  const message=JSON.parse(options.body).messages?.find(row=>row.role==='user');
  const document=message?.content?.find(row=>row.type==='document');
  if(document?.source?.media_type!==example.mediaType||document?.source?.data!==example.base64){
   throw Error('Esta demostración sólo admite el PDF ficticio del botón Descargar PDF de ejemplo.');
  }
  const bytes=Uint8Array.from(atob(document.source.data),char=>char.charCodeAt(0));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
  if(digest!==example.sha256)throw Error('El PDF no coincide con el ejemplo ficticio.');
  const prefix='Candidatos para buscar: ';
  const text=message.content.find(row=>row.type==='text'&&row.text.startsWith(prefix))?.text;
  const candidates=text?JSON.parse(text.slice(prefix.length)):[];
  const exact=candidates.filter(row=>row.code===example.code&&row.provider===example.provider&&Number.isInteger(row.id));
  if(exact.length!==1)throw Error('Abrí la preparación local ficticia que contiene el producto P1.');
  return new Response(JSON.stringify({content:[{text:JSON.stringify({items:[{
   id:exact[0].id,unit:example.unit,currency:example.currency,qty:example.quantity,
   description:'Producto ficticio P1',note:'Lectura de demostración, sin IA'
  }]})}]}),{status:200});
 };
}
module.exports={data,install};
