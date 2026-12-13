(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports){
  module.exports=factory(require('./claim-business-model.v1'),require('./record-list-model'),require('./stock-model-digest'),require('./claim-delete-policy'),require('./claim-derived-coverage.v1'));
 }else root.SVClaimDocumentAdapter=factory(root.SVClaimBusinessModel,root.SVRecordListModel,root.SVStockImages,root.SVClaimDeletePolicy,root.SVClaimDerivedCoverageBrowser);
})(globalThis,function(Business,Lists,Images,Links,Coverage){
 'use strict';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
 const fail=code=>Object.assign(Error('Revisá el estado y la sesión del reclamo antes de continuar.'),{code:'SV_CLAIM_'+code});
 const hash=row=>Images.sourceDigest(row);
 const kinds=new Set(['note','diagnose','remote-close']);
 function create({readFresh,compareAndUpdate,capture,current,allowed,operationId,readDerived,compareWithCoverage,pendingStorage,databaseId,now=Date.now}){
  if([readFresh,compareAndUpdate,capture,current,allowed,operationId,now].some(fn=>typeof fn!=='function'))throw TypeError('Faltan puertos de reclamos.');
  const handles=new WeakMap(),busy=new Set(),pending=new Map();
  if(pendingStorage!==undefined&&(!pendingStorage||typeof databaseId!=='string'||!/^[a-z0-9][a-z0-9.-]{0,252}$/i.test(databaseId||'')||
     ['getItem','setItem','removeItem'].some(k=>typeof pendingStorage?.[k]!=='function')))throw fail('STORAGE');
  const slot=(uid,id)=>'sv4.claim:'+databaseId+':'+uid+':'+id;
  function pendingFor(actor,id){
   if(!pendingStorage)return pending.get(id);
   if(!key(actor?.uid)||!current(actor))throw fail('SESSION');
   const text=pendingStorage.getItem(slot(actor.uid,id));
   if(text===null)return;
   let record;
   try{record=JSON.parse(text);}catch{throw fail('STORAGE');}
   if(!key(record?.operationId)||(!kinds.has(record.kind)&&record.kind!=='close-unresolved')||
     ![record.recordHash,record.summaryHash].every(v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)))throw fail('STORAGE');
   return {uid:actor.uid,id,kind:record.kind,operationId:record.operationId,recordHash:record.recordHash,summaryHash:record.summaryHash,
    source:'sisventas/reclamos/'+id,summary:'sisventas/listados_resumen/reclamos/'+id};
  }
  function remember(receipt){
   const {uid,id,kind,operationId,recordHash,summaryHash}=receipt;
   if(!pendingStorage){pending.set(id,receipt);return;}
   const k=slot(uid,id),value=JSON.stringify({kind,operationId,recordHash,summaryHash});
   try{pendingStorage.setItem(k,value);if(pendingStorage.getItem(k)!==value)throw fail('STORAGE');}
   catch{throw fail('STORAGE');}
  }
  function forget(actor,receipt){
   const entry=pendingFor(actor,receipt.id);
   if(entry?.operationId!==receipt.operationId||entry.recordHash!==receipt.recordHash||
      entry.summaryHash!==receipt.summaryHash||entry.uid!==receipt.uid||entry.kind!==receipt.kind)return;
   if(pendingStorage)pendingStorage.removeItem(slot(receipt.uid,receipt.id));
   else pending.delete(receipt.id);
  }
  function check(actor,kind,id){
   if(!actor||!key(actor.uid)||!current(actor)||allowed(actor,kind,id)!==true)throw fail('SESSION');
  }
  async function read(actor,kind,id,path){
   check(actor,kind,id);
   const value=structuredClone(await readFresh(path));
   check(actor,kind,id);
   return value;
  }
  async function prepare({claimKey:id,kind,expectedHash,note}={}){
   const covered=kind==='close-unresolved'&&typeof readDerived==='function'&&
    typeof Coverage?.validate==='function'&&typeof compareWithCoverage==='function';
   if(!key(id)||(!kinds.has(kind)&&!covered)||typeof expectedHash!=='string')throw fail('REVIEW');
   const actor=capture();
   check(actor,kind,id);
   if(busy.has(id)||pendingFor(actor,id))throw fail('PENDING');
   const source='sisventas/reclamos/'+id,summary='sisventas/listados_resumen/reclamos/'+id;
   const before=await read(actor,kind,id,source),index=await read(actor,kind,id,summary);
   if(!before||!index||await hash(before)!==expectedHash||await hash(index)!==await hash(Lists.summary('reclamos',before)))throw fail('STALE');
   const model=Business.addNote?Business:Business.create(Links,Lists,await Images.prepare([before]));
   check(actor,kind,id);
   const command={uid:actor.uid,name:actor.name,id:operationId(),at:now()};
   if(!key(command.id))throw fail('REVIEW');
   const input={claimKey:id,before,expectedHash,command,kind,note};
   const plan=kind==='note'?model.addNote(input):model.transition(input);
   let proof;
   if(covered){
    const evidence=await readDerived({claimKey:id,expectedHash});
    check(actor,kind,id);
    proof=await (Coverage.verify||Coverage.validate)({transition:plan,evidence});
   }
   const receipt={operationId:command.id,id,kind,uid:actor.uid,source,summary,
    recordHash:await hash(plan.record),summaryHash:await hash(plan.summary)};
   check(actor,kind,id);
   const handle=Object.freeze({operationId:command.id,claimKey:id});
   handles.set(handle,{actor,receipt,request:{...(covered?{coverage:proof.snapshot}:{}),operationId:command.id,preconditions:{[source]:before,[summary]:index},patch:{...plan.patch,[summary]:plan.summary}}});
   return handle;
  }
  async function commit(handle){
   const state=handles.get(handle);
   if(!state)throw fail('REVIEW');
   const {actor,receipt,request}=state,{kind,id,operationId}=receipt;
   check(actor,kind,id);
   if(busy.has(id)||pendingFor(actor,id))throw fail('PENDING');
   handles.delete(handle);
   remember(receipt);
   busy.add(id);
   try{
    const submit=request.coverage?compareWithCoverage:compareAndUpdate;
    check(actor,kind,id);
    const ack=await submit(request);
    if(ack?.operationId===operationId&&typeof ack.committed==='boolean')forget(actor,receipt);
    if(ack?.committed===false&&ack.operationId===operationId)return {status:'rejected',operationId};
    if(ack?.committed===true&&ack.operationId===operationId)return {status:'committed',operationId};
   }catch{
    // El transporte puede perder la respuesta incluso después de aplicar el lote.
   }finally{busy.delete(id);}
   // Sin acuse se conserva el intento original para resolverlo sin repetirlo.
   return {status:'unknown',operationId};
  }
  async function resolve(id){
   if(!key(id)||busy.has(id))throw fail('REVIEW');
   const actor=capture(),receipt=pendingFor(actor,id);
   if(!receipt)return {status:'none'};
   const {kind,operationId,source,summary}=receipt;
   check(actor,kind,id);
   if(actor.uid!==receipt.uid)throw fail('SESSION');
   const record=await read(actor,kind,id,source),index=await read(actor,kind,id,summary);
   const matches=record?._svListOperation===operationId&&index?._svListOperation===operationId&&
    await hash(record)===receipt.recordHash&&await hash(index)===receipt.summaryHash;
   check(actor,kind,id);
   if(matches)forget(actor,receipt);
   return {status:matches?'committed':'unknown',operationId};
  }
  return Object.freeze({prepare,commit,resolve});
 }
 return Object.freeze({create});
});
