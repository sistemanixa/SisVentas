'use strict';
const References=require('./purchase-split-reference-guard'),F=require('./sale-financial-dependencies-model');
const ROOT='sisventas/listas_materiales';
async function protect({patch,read,beforeCommit}){
 const ids=new Set();for(const path of Object.keys(patch)){
  if(path===ROOT||ROOT.startsWith(path+'/'))throw Object.assign(Error('Las preparaciones deben guardarse por sus registros.'),{code:'SV_PURCHASE_SPLIT_SCOPE',statusCode:409});
  if(path.startsWith(ROOT+'/'))ids.add(path.split('/')[2]);
 }
 for(const recordKey of ids){const path=ROOT+'/'+recordKey,record=await read(path);if(!record?.splitManifest)continue;await References.check({recordKey,record,read});const digest=F.digest(record);beforeCommit(async({readFresh})=>{const fresh=await readFresh(path);if(F.digest(fresh)!==digest)throw Object.assign(Error('La preparación de origen cambió.'),{code:'SV_PURCHASE_SPLIT_BASE_IN_USE',statusCode:409});await References.check({recordKey,record:fresh,read:readFresh});});}
}
module.exports=Object.freeze({protect});
