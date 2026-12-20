'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const DB=require('./oc-integral-sqlite.cjs'),Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {execute}=require('../../cotizador/purchase-preparation-command-v4');
const {createOCKeys}=require('./v4-oc-signed-tree.cjs');
const {wire}=require('./v4-oc-lease-local.cjs'),Command=require('./oc-point-command.cjs');
const F=require('../../cotizador/sale-financial-dependencies-model');
const Joint=require('../../js/core/v4/receipt-joint'),Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
async function fixture(t,{setup,afterSeed,quantity=2,storeFactory,preparationFactory=Store.open,beforeApply,keys=createOCKeys()}={}){
 const sessionId='demo-pagos123',listKey='venta_s',cutId='fixture-cut';
 const initial=await require('./oc-preparation-seed.cjs')(t,100,sessionId);
 await setup?.(initial);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f2f4-point-')),file=path.join(dir,'demo.sqlite');
 const db=DB.open(file,initial),current=()=>({uid:'u',svAccessVersion:1});
 t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
 await afterSeed?.({file,initial,current,sessionId});
 const operator=()=>({...current(),role:'admin',permissionRevision:initial.sv_permisos.admin.indiceRevision,sessionId,cutId});
 for(const [kind,body] of [['prepare-sale',{saleKey:'s'}],['save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]}],['confirm',{listKey}]]){
  const store=preparationFactory(file,DB.base);
  const input={...body,expectedHash:F.sourceDigest(db.point(kind==='prepare-sale'?'sisventas/ventas/s':'sisventas/listas_materiales/'+listKey))};
  try{await execute({store,current:operator,sessionId,command:{kind,operationId:'f8-fixture-'+kind,input}});}finally{store.close();}
 }
 const orderKey=db.point('sisventas/ventas/s').ordenesCompraIds[0],commands={};
 const open=()=>Command.open({file,current,keys,storeFactory,beforeApply,coordinatedSession:sessionId});
 function recover(purpose){
  const p=open();try{return commands[purpose]?p.recover(purpose,commands[purpose]):null;}finally{p.close();}
 }
 async function run(purpose){
  if(commands[purpose])return recover(purpose);
  const claims=current(),identity={uid:claims.uid,claims},active=()=>current().uid===claims.uid&&current().svAccessVersion===1;
  const readFresh=async p=>wire(db.point(p)),order=await readFresh('sisventas/ordenes/'+orderKey);
  const memory=new Map(),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
  const common={capture:()=>identity,current:active,databaseId:new URL(Command.databaseURL).searchParams.get('ns'),cutId,readFresh,
   operationId:()=>purpose+'01'};
  // Valid only for this invocation. A later query reads its own proof.
  let verified;
  const send=async intent=>{
   a.ok(!commands[purpose]);commands[purpose]=structuredClone(intent);
   const p=open();
   try{
    const ack=await p.send(purpose,intent);
    a.ok(active()&&ack?.committed===true&&ack.operationId===intent.operationId&&
     ['committed','replay'].includes(ack.status)&&Number.isSafeInteger(ack.decisionRevision)&&ack.decisionRevision>0);
    verified=structuredClone(ack);
    return ack;
   }finally{p.close();}
  };
  if(purpose==='receipt'){
   const port=Joint.client(send,q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current:active,actor:identity,cutId});
   const adapter=Adapter.create({...common,...port,canReceive:active,pendingStorage:storage,projectSale:Projection.create()});
   await adapter.commit(await adapter.prepare({orderKey,expectedRevision:order._svReadRevision,lines:[
    {index:0,quantity,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]}));
  }else{
   const client=require('../../js/core/v4/receipt-annul-session').create({...common,storage,sendIntent:send});
   await client.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto ficticio',
    receiptIds:['receipt01'],quantities:[{index:0,quantity}],custody:'none-affected',priorEffect:'not-reversed'}});
  }
  a.equal(memory.size,0);
  a.ok(active()&&verified&&verified.operationId===commands[purpose].operationId);
  return {...verified,status:'replay'};
 }
 function readOC(id){
  const p=require('./oc-point-backup.cjs').open({file,current,databaseURL:Command.databaseURL,storeFactory,
   publicKeys:{receipt:keys.receipt.publicKey,annul:keys.annul.publicKey}});
  try{return p.readBackup(id);}finally{p.close();}
 }
 return {file,db,current,keys,sessionId,orderKey,readOC,receive:()=>run('receipt'),annul:()=>run('annul'),recover};
}
module.exports={fixture};
