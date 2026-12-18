'use strict';
const crypto=require('node:crypto');
const forge=require('node-forge');
const {GoogleAuth}=require('google-auth-library');
const auth=new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']});
const key='projects/nixa-sisventas/locations/southamerica-east1/keyRings/sisventas-fiscal/cryptoKeys/arca-wsfe/cryptoKeyVersions/1';
function certificado(){
 const crt=new crypto.X509Certificate(Buffer.from(process.env.SV_ARCA_CERT_DER||'','base64'));
 const keyMatch=crt.publicKey.equals(crypto.createPublicKey("-----BEGIN PUBLIC KEY-----\r\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtQSnuLrtA7763Ope4Ze4\r\n4SkWvslUQZhFz0nmtyUeeIgoFJAj7WW3yAeIZTncROVbYdn6V7YBpjlsRXOjZb45\r\nx3GRcSBgQcsHRrTJNazcxDgaNIIGdG0tTR/RV4yWN1iS7NJyJcholwmHVuKyFnyb\r\n3UBkxfH/YQxKzds06uD90dvbw2bmJDZTLx/dnUu4raruCYVqIHERxGQgCKy/CAjA\r\nFeOaMz7wZlcU1PnQKbYXR3S1ydkm5RshCjkvWka53aCdOSDDQJLU3nI8i/abtQBk\r\nbcNUy4SK4Z5NcnIh+Sd3j+u358vNneqYGrZsGeh0SIrd/UkZcQ+06zXtmkmtdQnO\r\niQIDAQAB\r\n-----END PUBLIC KEY-----\r\n"));
 if(!keyMatch||!/^CN=sisventasnube$/im.test(crt.subject)||Date.parse(crt.validFrom)>Date.now()||Date.parse(crt.validTo)<=Date.now())throw Error('Certificado de nube inválido o vencido');
 return crt;
}
async function firmarKms(bytes){
 const client=await auth.getClient();
 const digest=crypto.createHash('sha256').update(bytes).digest('base64');
 const {data}=await client.request({url:'https://cloudkms.googleapis.com/v1/'+key+':asymmetricSign',method:'POST',timeout:10000,retry:false,data:{digest:{sha256:digest}}});
 if(data.name!==key||!data.signature)throw Error('Firma no válida');
 return Buffer.from(data.signature,'base64');
}
async function cms(crt,firmar,now=Date.now()){
 const stamp=ms=>new Date(ms).toISOString().replace(/\.\d{3}Z$/,'Z');
 const bytes=Buffer.from('<loginTicketRequest version="1.0"><header><uniqueId>'+Math.floor(now/1000)+'</uniqueId><generationTime>'+stamp(now-300000)+'</generationTime><expirationTime>'+stamp(now+600000)+'</expirationTime></header><service>wsfe</service></loginTicketRequest>');
 const sig=await firmar(bytes);
 if(!crypto.verify('sha256',bytes,crt.publicKey,sig))throw Error('La firma no coincide con el certificado');
 const cert=forge.pki.certificateFromPem(crt.toString());
 const signed=forge.pkcs7.createSignedData();
 signed.content=forge.util.createBuffer(bytes.toString('binary'));
 signed.addCertificate(cert);
 signed.addSigner({certificate:cert,digestAlgorithm:forge.pki.oids.sha256,key:{sign(md){
  if(md.digest().toHex()!==crypto.createHash('sha256').update(bytes).digest('hex'))throw Error('Contenido inesperado');
  return sig.toString('binary');
 }}});
 signed.sign();
 return forge.util.encode64(forge.asn1.toDer(signed.toAsn1()).getBytes());
}
module.exports={certificado,cms,solicitud:()=>cms(certificado(),firmarKms)};
