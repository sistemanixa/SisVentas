'use strict';
const Immutable=require('./delete-immutable-sqlite.cjs');
// No hay montaje implícito ni directorios de producción. El laboratorio pasa una
// conexión de prueba propia y la función que acredita una sesión en este corte.
function mount({installation,db,session,databaseId,cutId}){
 const storage=Immutable.saleStorage(db);
 const access=async(actor,purpose)=>{
  const live=await session(actor,purpose);
  if(!live||live.uid!==actor.uid||live.version!==actor.claims.svAccessVersion||
     !Number.isSafeInteger(live.version)||live.databaseId!==databaseId||live.cutId!==cutId||
     live.allowed!==true||live.purpose!==purpose)throw Error('Sesión de laboratorio no acreditada');
  return {allowed:true,databaseId,cutId,sessionId:live.sessionId,revision:live.revision};
 };
 return installation.installLocalSaleWithdrawal({storage,access,databaseId,cutId});
}
module.exports={mount};
