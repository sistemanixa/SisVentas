'use strict';
const Graph=require('./sale-delete-target-index');
const Financial=require('./sale-financial-dependencies-model');
const SourceShape=require('./purchase-exterior-source-shape');
const INTENTS='sv_purchase_changes',PENDING='sv_purchase_pending',modulus=1n<<256n;
const fail=message=>Object.assign(new Error(message),{code:'SV_PURCHASE_PROJECTION',statusCode:409});
const validKey=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
const capabilities=new WeakMap();
const accumulate=(value,image,sign)=>((BigInt('0x'+value)+BigInt(sign)*BigInt('0x'+Financial.digest(image))+modulus)%modulus).toString(16).padStart(64,'0');
function validateIntent(value,operationId){
  if(!validKey(operationId)||!Graph.plain(value)||Object.keys(value).sort().join(',')!=='actorUid,at,jointKey,kind,operationId,records,schema'||value.operationId!==operationId||value.schema!==1||!['joint-create','list-edit','stock-create'].includes(value.kind)||!validKey(value.actorUid)||!validKey(value.jointKey)||!Number.isSafeInteger(value.at)||value.at<=0||!Graph.plain(value.records))throw fail('La intención de compra no es válida.');
  const ids=Object.keys(value.records);
  if((value.kind!=='joint-create'?ids.length!==1:ids.length<3||ids.length>21)||!ids.includes(value.jointKey))throw fail('La compra no identifica todos sus registros.');
  for(const id of ids){
    const revision=value.records[id];
    const fields=id===value.jointKey?'afterRevision,beforeRevision':'afterRevision,beforeRevision,sourceIndex';
    if(!validKey(id)||!Graph.plain(revision)||Object.keys(revision).sort().join(',')!==fields||!Number.isSafeInteger(revision.beforeRevision)||revision.beforeRevision<0||!Number.isSafeInteger(revision.afterRevision)||revision.afterRevision!==revision.beforeRevision+1||id!==value.jointKey&&(typeof revision.sourceIndex!=='string'||!/^(?:[0-9]|1[0-9])$/.test(revision.sourceIndex)))throw fail('Las revisiones de compra no son válidas.');
  }
  if(['joint-create','stock-create'].includes(value.kind)&&value.records[value.jointKey].beforeRevision!==0)throw fail('La preparación debe ser nueva.');
  if(value.kind==='stock-create'&&value.jointKey!=='ST_'+operationId)throw fail('La creación no identifica su preparación.');
  return value;
}
async function prepare({operationId,read}){
  if(!validKey(operationId)||typeof read!=='function')throw fail('La operación de compra no es válida.');
  const snapshots=new Map();
  async function capture(path){if(!snapshots.has(path))snapshots.set(path,structuredClone(await read(path)));return structuredClone(snapshots.get(path));}
  const pending=await capture(PENDING);
  if(pending!==null&&(!Graph.plain(pending)||Object.entries(pending).some(([id,value])=>!validKey(id)||value!==true)))throw fail('Los pendientes de compra no son válidos.');
  if(!pending||!Object.hasOwn(pending,operationId))return {missing:true,patch:{},snapshots};
  const intentPath=INTENTS+'/'+operationId,intent=await capture(intentPath);
  validateIntent(intent,operationId);
  const coverage=Graph.validateCoverage(await capture(Graph.ROOT+'/coverage'));
  const config=await capture(Graph.CONFIG);
  if(!Graph.plain(config)||config.ready!==false)throw fail('El índice debe permanecer pendiente hasta completar las relaciones.');
  Graph.validateConfig({...config,ready:true},coverage);
  const ids=Object.keys(intent.records),rows=Object.fromEntries(await Promise.all(ids.map(async id=>[id,await capture('sisventas/listas_materiales/'+id)])));
  for(const id of ids){const row=rows[id];if(!Graph.plain(row)||!Number.isSafeInteger(row._svReadRevision)||row._svReadRevision<intent.records[id].afterRevision||row._svReadRevision===intent.records[id].afterRevision&&row._svReadOperation!==operationId)throw fail('Falta comprobar una revisión de la compra.');}
  const joint=rows[intent.jointKey],sources=joint.sources;
  if(intent.kind!=='joint-create'&&joint.purchaseProjectionOperationId!==operationId)throw fail('La actualización pendiente no corresponde a esta preparación.');
  if(intent.kind==='stock-create'&&(joint.purchaseOperationId!==operationId||joint.origen!=='stock_paraguay'||joint.estado!=='preparacion'||joint.ventaFbKey||joint.ventaId||joint.sources||(joint.items||[]).length||(joint.ordenesIds||[]).length||joint.compraConfirmacion))throw fail('La creación no corresponde a una preparación vacía de stock.');
  if(intent.kind==='joint-create'&&(joint.origen!=='conjunta'||!Array.isArray(sources)||sources.length!==ids.length-1||new Set(sources.map(source=>source.listId)).size!==sources.length||sources.some(source=>!ids.includes(source.listId)||source.listId===intent.jointKey||rows[source.listId].compraConjuntaId!==intent.jointKey||!source.ventaFbKey||rows[source.listId].ventaFbKey!==source.ventaFbKey)))throw fail('Las relaciones de la compra cambiaron.');
  for(const id of ids.filter(id=>id!==intent.jointKey))if(sources[Number(intent.records[id].sourceIndex)]?.listId!==id)throw fail('La posición de una fuente no coincide con la intención.');
  const patch={};let changed=false;
  for(const id of ids){
    const path='sisventas/listas_materiales/'+id,indexPath=Graph.recordPath(path),before=await capture(indexPath),after=Graph.image(path,rows[id]);
    if(before!==null){Graph.validateImage(before);if(before.path!==path)throw fail('El índice apunta a otro registro.');}
    if(Financial.digest(before)===Financial.digest(after))continue;
    changed=true;
    if(before){coverage.records--;coverage.sourceAccumulator=accumulate(coverage.sourceAccumulator,before,-1);for(const token of before.tokens||[])patch[Graph.ROOT+'/refs/'+token+'/'+Financial.digest(path)]=null;}
    patch[indexPath]=after;
    coverage.records++;coverage.sourceAccumulator=accumulate(coverage.sourceAccumulator,after,1);
    for(const token of after.tokens||[])patch[Graph.ROOT+'/refs/'+token+'/'+Financial.digest(path)]=true;
  }
  if(changed){coverage.revision++;Graph.validateCoverage(coverage);patch[Graph.ROOT+'/coverage']=coverage;}
  Object.assign(patch,SourceShape.patchForChanges(ids.map(id=>({path:'sisventas/listas_materiales/'+id,after:rows[id]}))));
  patch[PENDING+'/'+operationId]=null;
  if(Object.keys(pending).length===1)patch[Graph.CONFIG+'/ready']=true;
  return {missing:false,patch,snapshots,operationId};
}
function consume(plan,scope){
  const capability=plan&&capabilities.get(plan);
  if(!capability||capability.scope!==scope)throw fail('La proyección no pertenece a este guardado.');
  capabilities.delete(plan);
  return {operationId:capability.operationId,patch:structuredClone(capability.patch)};
}
function create({guard,store,stageProjection,actor}={}){
  if(typeof guard?.run!=='function'||typeof store?.read!=='function'||typeof stageProjection!=='function'||typeof actor!=='function')throw fail('El proyector de compras no está conectado.');
  async function process(operationId){
    if(!validKey(operationId))throw fail('La operación de compra no es válida.');
    let phase='pending';
    try{
    // Creation and its pending marker commit atomically. An absent marker
    // means there is no projection left to perform, including a repeated event.
    // Avoid acquiring a write fence or creating a receipt for that no-op.
    if(await store.read(PENDING+'/'+operationId)===null)return {projected:false,alreadyProcessed:true};
    phase='guard';
    return await guard.run(await actor(operationId),async scope=>{
      phase='prepare';
      const plan=await prepare({operationId,read:path=>scope.get(path)});
      if(plan.missing)return {projected:false,alreadyProcessed:true};
      const snapshots=structuredClone(plan.snapshots);
      scope.beforeCommit(async({readFresh})=>{await Promise.all([...snapshots].map(async([path,before])=>{if(Financial.digest(await readFresh(path))!==Financial.digest(before))throw fail('Las fuentes cambiaron antes de confirmar las relaciones.');}));});
      capabilities.set(plan,{scope,operationId,patch:structuredClone(plan.patch)});
      try{
        phase='stage';
        await stageProjection({scope,plan});
        if(capabilities.has(plan))throw fail('El guardado no confirmó el contrato del proyector.');
      }finally{capabilities.delete(plan);}
      phase='commit';return {projected:true,operationId};
    });
    }catch(error){const value=error&&typeof error==='object'&&Object.isExtensible(error)?error:fail('No se pudo confirmar la actualización de vínculos.');value.svPurchaseProjectionPhase=phase;throw value;}
  }
  return Object.freeze({process});
}
module.exports={INTENTS,PENDING,validateIntent,prepare,consume,create};
