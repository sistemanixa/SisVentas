'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {open,base}=require('./oc-integral-sqlite.cjs');
const {local}=require('./oc-durable-client.cjs');
const F=require('../../cotizador/sale-financial-dependencies-model');
function browser(){
 // Omit CommonJS globals, keeping native structuredClone in the same JS realm.
 const context={crypto:globalThis.crypto};
 for(const name of ['purchase-order-models.v1','operational-read-model','stock-clean-commit.v1','stock-model-digest','purchase-canonical-projections.v1','purchase-order-sale-projection.v1','purchase-order-receipt-adapter.v1','v4/receipt-joint','v4/receipt-annul-session']){
  const file=path.resolve(__dirname,'../../js/core/'+name+'.js');
  vm.compileFunction(fs.readFileSync(file,'utf8'),['globalThis','module','require'],{filename:file})(context,undefined,undefined);
 }
 return context;
}
async function run({kind,action,request,cutAt,race,peer=false,uid='actor',databaseId=base,cutId='fixture-cut',op}){
 const dir=process.cwd(),file=path.join(dir,'business.sqlite');
 if(!fs.existsSync(file)||!fs.existsSync(path.join(dir,'client.sqlite')))throw Error('Missing trial');
 const clientDir=peer?fs.mkdtempSync(path.join(dir,'peer-')):dir;
 const store=open(file),client=local(clientDir,peer),{orderKey}=request;
 // Private child-process harness only. No command field selects the server mode.
 const coordinatedSession=process.env.SV_TEST_OC_F8==='indexed-v2'?'demo-pagos123':undefined;
 const identity={uid,claims:{uid,svAccessVersion:coordinatedSession?1:8}};
 let sends=0,live=true,proof;
 const current=()=>live;
 try{
  const {SVReceiptJointV4:Joint,SVPurchaseOrderReceiptAdapter:Adapter,SVPurchaseOrderSaleProjection:Projection,SVReceiptAnnulSessionV4:Session}=browser();
  const pending=JSON.parse(client.pending()||'null');
  const port=store.connect({coordinatedSession,identity,databaseId,cutId,current,
   cut:point=>{if(point===cutAt)process.exit(point==='before'?71:72);},
   beforeApply:async r=>{
    if(!race||race==='duplicate')return;
    if(race==='peer'){
     const rival=await run({kind,action:'submit',peer:true,request,op:'peer02'});
     require('node:assert/strict').equal(rival.result?.status,'committed',JSON.stringify(rival));
     return;
    }
    const other=open(file);
    try{
     if(race==='session'){live=false;return;}
     if(race==='derived'){
      const p=r.targets.find(p=>!r.readPaths.includes(p)&&!p.startsWith('sisventas/'));
      if(!p)throw Error('No write-only destination');other.mutate(p,{newer:true});
     }else other.mutate(race.path,race.value);
    }finally{other.close();}
   }});
  async function send(body){
   if(action!=='submit'||++sends!==1)throw Error('Unexpected resend');
   const intent=JSON.parse(JSON.stringify(body));
   if(race==='duplicate'){
    const saved=await port.send(kind,intent);
    const replay=await port.send(kind,intent);
    if(replay.status!=='replay')throw Error('Replay failed');
    const altered=structuredClone(intent);
    if(kind==='annul')altered.declaration.reason+=' diferente';else altered.lines[0].unitCost++;
    await require('node:assert/strict').rejects(port.send(kind,altered),{code:'SV_OC_RECEIPT_CONFLICT'});
    return saved;
   }
   return port.send(kind,intent);
  }
  async function readFresh(p){
   if(action==='submit')return store.point(p);
   if(!pending)throw Error('Unexpected read');
   proof??=await port.evidence(kind,orderKey,pending.operationId);
   return proof.readFresh(p);
  }
  const storage={...client.pendingStorage,removeItem:k=>{
   if(action==='resolve'){if(!proof)throw Error('Missing evidence');return proof.clear(()=>client.pendingStorage.removeItem(k));}
   client.pendingStorage.removeItem(k);
  }};
  const common={databaseId,cutId,current,capture:()=>identity,operationId:()=>op,readFresh};
  let result;
  if(kind==='receipt'){
   const joint=Joint.client(send,q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current,actor:identity,cutId});
   const adapter=Adapter.create({...common,...joint,canReceive:current,pendingStorage:storage,projectSale:Projection.create()});
   result=action==='submit'?await adapter.commit(await adapter.prepare(request)):await adapter.resolve(orderKey);
  }else{
   const session=Session.create({...common,storage,sendIntent:send});
   const order=action==='submit'?store.point('sisventas/ordenes/'+orderKey):null;
   result=action==='submit'?await session.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{
    kind:'incorrect-entry',reason:'Ingreso erróneo de ensayo',receiptIds:order.recepciones.map(e=>e.id),
    quantities:request.lines.map(({index,quantity})=>({index,quantity})),custody:'none-affected',priorEffect:'not-reversed'}}):await session.resolve(orderKey);
  }
  return {sends,result};
 }catch(e){
  return {sends,error:e.code||e.message,stack:e.stack,cause:e.cause?.stack,nested:e.cause?.cause?.stack};
 }finally{client.close();store.close();}
}
if(require.main===module)run(JSON.parse(fs.readFileSync(0,'utf8'))).then(out=>process.stdout.write(JSON.stringify(out)));
