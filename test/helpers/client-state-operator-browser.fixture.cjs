'use strict';
const {start}=require('../fixtures/commercial-full-app.cjs');
async function fixture(){
 const local=await start({count:2,accountsRollout:false});
 // Initial synthetic data only. Application actions, dialogs and writers are not replaced.
 const clients={
  alone:{id:'C-DELETE',nombre:'Cliente eliminación ficticia',activo:true},
  inactive:{id:'C-REACTIVATE',nombre:'Cliente reactivación ficticia',activo:false},
  unified:{id:'C-UNIFIED',nombre:'Cliente baja ficticia',activo:true},
  secondary:{id:'C-SEDE',nombre:'Sede inactiva ficticia',clientePrincipalFbKey:'unified',activo:false,dir:'Calle sintética 2'}
 };
 const structures={group:{esquema:1,nombre:'Cliente baja ficticia',principalLegacyFbKey:'unified',legacyFbKeys:['unified','secondary'],sedes:{main:{legacyFbKey:'unified',activo:true},extra:{legacyFbKey:'secondary',activo:false,dir:'Calle sintética 2'}}}};
 const index={unified:{clienteKey:'group',sedeKey:'main'},secondary:{clienteKey:'group',sedeKey:'extra'}};
 Object.assign(local.backend.state.sisventas,{clientes:structuredClone(clients),clientes_unificados:structuredClone(structures),clientes_unificados_indice:structuredClone(index)});
 return{...local,clients,structures,index,bootstrap(body){
  if(!body.includes('const fixtureRoot'))throw Error('Missing genuine fixture root');
  return body+'\nfixtureRoot.sisventas.clientes='+JSON.stringify(clients)+';\nfixtureRoot.sisventas.clientes_unificados='+JSON.stringify(structures)+';\nfixtureRoot.sisventas.clientes_unificados_indice='+JSON.stringify(index)+';\n';
 }};
}
module.exports={fixture};
