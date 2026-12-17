'use strict';
const Plan=require('../../cotizador/client-scope-plan-v4');
function fixture(key='principal'){
 const originals=Object.fromEntries(Plan.roots.map(k=>[k,{}]));
 const row=alias=>originals['sisventas/'+alias];
 const group=row('clientes_unificados').grupo1={esquema:1,principalLegacyFbKey:'principal',nombre:'Ficha',legacyFbKeys:['principal','segunda'],cantidadSedes:2,sedes:{}};
 for(const [i,k]of group.legacyFbKeys.entries()){
  const id=String(i+101),dir='Lugar '+i;
  row('clientes')[k]={id,nombre:'Ficha',dir,telefono:'telefono',...(i?{clientePrincipalFbKey:'principal'}:{})};
  group.sedes['sede_'+k]={legacyFbKey:k,legacyId:id,direccion:dir};
  row('clientes_unificados_indice')[k]={clienteKey:'grupo1',sedeKey:'sede_'+k};
  const manifest={owner:k,count:2,exclusive:true,revision:'a'.repeat(64)};
  row('credencialesPorCliente')[k]={...manifest};
  row('credenciales')[id]={...manifest};
 }
 row('clientes').otro={id:'700',nombre:'Otro'};
 const context={actor:{uid:'admin',role:'admin',permissionRevision:7,impersonating:false,canDeleteClient:true},
  target:key==='grupo'?{scope:'grupo',groupKey:'grupo1'}:{scope:'domicilio',groupKey:'grupo1',clientKey:key},
  snapshot:{databaseId:'demo',cutId:'cut',exhaustive:true,originals}};
 const service=Plan.create();
 const backup=h=>({backupId:'backup',databaseId:'demo',cutId:'cut',verified:true,sourceHash:h.sourceHash});
 return {context,group,row,service,backup};
}
module.exports={fixture};
