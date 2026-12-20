const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/claim-sale-creation-demo.cjs');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const {digest,child,parts,put}=require('../cotizador/labor-guard');
const {verifyCreation}=require('../cotizador/claim-sale-creation-trial-v4');
const active='sv_claim_sale_creation/v1/bySale/s',sale='sisventas/ventas/s',claim='sisventas/reclamos/r';
async function run(detach){
 const f=await fixture({sinId:detach});
 await f.open().create(f.command);
 const input={ventas:{s:f.b.get(sale)},reclamos:{r:f.b.get(claim)},comprobantesVenta:{},pagos:{},presupuestos:{},ordenes_trabajo:{},agenda:{}};
 const h=await create({mode:'indexed',input,claimDelete:true,offlineClaim:true,offlinePaymentHistory:true});
 h.set('sv_permisos/admin/indiceModulos/soporte',true);
 h.set('sv_permisos/admin/acciones/soporte/eliminar',true);
 for(const p of [active,'sv_labor_receipts/'+f.command.id])h.set(p,f.b.get(p));
 const cmd={id:'remove-demo-01',reclamoKey:'r',expectedHash:digest(h.get(claim))};
 if(detach)Object.assign(cmd,{mode:'detach-sale',targetKey:'s',targetHash:digest(h.get(sale))});
 const res=await h.request(cmd);
 a.equal(res.body.committed,true);
 a.deepEqual((await h.request(cmd)).body,res.body);
 a.equal(h.commits.length,1);
 a.equal(h.get(sale),null);
 a.deepEqual(h.get(active),f.b.get(active));
 return {cmd,...h.commits[0]};
}
const read=(tree,p)=>child(tree,p.split('/'));
const write=(tree,p,v)=>put(tree,p.split('/'),v);
const archive='sv_claim_sale_creation/v1/retired/create-demo-01';
const receipt='sv_labor_receipts/remove-demo-01';
// Ensayo sobre el delta ya autorizado del comando. Sin aplicar ni firmar cambios en el servicio.
async function retire({cmd,before,patch},current){
 const revision=digest(before),get=p=>read(before,p),event=get(active),lease=before.sv_labor_guard;
 const proof=await verifyCreation({saleKey:'s',claimKey:'r',sale:get(sale),claim:get(claim),context:{base:'demo'},readPoint:get});
 a.ok(proof);
 a.equal(event.operationId,'create-demo-01');
 a.equal(get(archive),null);
 a.equal(get(receipt),null);
 a.equal(cmd.id,'remove-demo-01');
 a.equal(cmd.reclamoKey,'r');
 a.equal(cmd.expectedHash,digest(get(claim)));
 a.equal(lease.opId,cmd.id);
 a.equal(lease.digest,digest(cmd));
 const ack=patch[receipt];
 a.equal(ack.actorUid,lease.actorUid);
 a.equal(ack.digest,lease.digest);
 a.equal(ack.fence,lease.fence);
 a.equal(patch[sale],null);
 const result={ok:true,committed:true,reclamoKey:'r',ventaKey:'s'};
 if(cmd.mode){
  a.equal(cmd.mode,'detach-sale');
  a.equal(cmd.targetKey,'s');
  a.equal(cmd.targetHash,digest(get(sale)));
  Object.assign(result,{detachedKind:'sale',targetKey:'s'});
  for(const k of ['ventaId','ventaKey','ventaFbKey'])a.ok(!Object.hasOwn(patch[claim],k));
 }else a.equal(patch[claim],null);
 a.deepEqual(ack.result,result);
 const record={schema:1,event,removedBy:cmd.id,receiptHash:digest(ack)};
 let next=before;
 for(const [key,value] of Object.entries({...patch,[archive]:record,[active]:null}))next=write(next,key,value);
 a.equal(digest(current()),revision);
 return next;
}
for(const detach of [true,false])test('Soporte retiro por ciclo '+(detach?'parcial':'total'),async()=>{
 const x=await run(detach);
 const next=await retire(x,()=>x.before);
 a.equal(read(next,active),null);
 a.deepEqual(read(next,archive).event,read(x.before,active));
 a.equal(read(next,archive).receiptHash,digest(read(next,receipt)));
 const original='sv_labor_receipts/create-demo-01';
 a.deepEqual(read(next,original),read(x.before,original));
 for(const [p,v] of Object.entries(x.patch))a.deepEqual(read(next,p),v);
 for(const [p,v] of [[active,null],[archive,{}],[sale+'/_svClaimSaleCreationId','other-id'],[original+'/actorUid','other'],[claim+'/ventaId','V2']]){
  const before=write(x.before,p,v);
  await a.rejects(retire({...x,before},()=>before),a.AssertionError);
 }
 await a.rejects(retire(x,()=>next),a.AssertionError);
 if(!detach)return;
 const f=await fixture({sinId:true});
 for(const k of Object.keys(next))if(k==='sisventas'||k.includes('sale')||k.includes('history'))f.state[k]=structuredClone(next[k]);
 f.state.sv_labor_receipts=next.sv_labor_receipts;
 f.state.sv_claim_sale_creation=structuredClone(x.before.sv_claim_sale_creation);
 const command={...f.command,id:'create-demo-02',claimHash:digest(read(next,claim))};
 await a.rejects(f.open().create(command),{code:'SV_CLAIM_SALE_CREATE_REVIEW'});
 f.state.sv_claim_sale_creation=structuredClone(next.sv_claim_sale_creation);
 await f.open().create(command);
 a.equal(f.b.get(active).operationId,command.id);
 a.ok(await f.verify());
 await a.rejects(retire(x,()=>f.state),a.AssertionError);
 a.deepEqual(f.b.get(archive),read(next,archive));
});
