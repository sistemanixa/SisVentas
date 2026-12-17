'use strict';
const {open}=require('../../cotizador/local-admin-delete-sqlite-v4');
const [directory,stage,id,hash]=process.argv.slice(2);
async function run(){
 const authority=()=>({uid:'admin',role:'admin',permissionRevision:7,impersonating:false,
  canDeleteClient:true,canDeleteSale:true,canDeleteOT:true});
 const db=await open({directory,authority,checkpoint:phase=>{if(stage===phase)process.exit(71);}});
 if(stage.startsWith('restore'))await db.restore({id,receiptHash:hash});
 else await db.confirm({id,reviewHash:hash});
 db.close();
 throw Error('No se alcanzó la interrupción prevista');
}
run().catch(e=>{console.error(e.code||e.message);process.exitCode=1;});
