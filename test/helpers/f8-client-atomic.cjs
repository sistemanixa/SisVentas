'use strict';
const a=require('node:assert/strict');
const {load}=require('./app-functions.cjs');
function install(f){
 const {root}=f;
 a.equal(root.SVClientAccountHost.coordinated(),true);
 root.FB_PATHS.clientes='sisventas/clientes';
 root.SVGuardedWrites=require('../../js/core/guarded-writes');
 root.SVV4ClientAddressEdit=require('../../js/core/v4/client-address-edit');
 load(root,['rolActualNormalizado','esAdmin','permisoModulo','_clienteFirmaAlta','_clienteClaveEstructura','_clienteCategoriaSede','_clienteContextoPersistencia','svEsperarRespuestaGuardado','fbGuardarCliente']);
 const send=root.fetch;
 root.fetch=async(url,options)=>{
  if(new URL(url).pathname==='/laboral/escritura'){
   const cmd=JSON.parse(options.body);
   if(Object.keys(cmd.expectedHashes||{}).some(p=>p.startsWith('sisventas/clientes/')))f.commands.push(cmd);
  }
  return send(url,options);
 };
 function read(){
  root.clientesData=Object.entries(f.get('sisventas/clientes')||{}).map(([fbKey,row])=>({...row,fbKey}));
  root.clientesUnificadosIndice=f.get('sisventas/clientes_unificados_indice')||{};
  root.clientesUnificadosData=f.get('sisventas/clientes_unificados')||{};
 }
 read();
 return {read};
}
module.exports={install};
