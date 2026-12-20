'use strict';
// Puerto de servicio sin ruta instalada. El anfitrión fija corte, almacenamiento y autoridad.
const {randomUUID}=require('node:crypto');
const {digest}=require('./labor-guard');
const Backup=require('./sale-delete-backup-v4');
const {createSaleDeleteCommand}=require('./sale-delete-command');
const check=ok=>{if(!ok)throw Object.assign(Error('No se pudo acreditar el retiro protegido de la venta.'),{code:'SV_SALE_CUSTODY',statusCode:409});};
const key=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(x)&&!['__proto__','prototype','constructor'].includes(x);
const pathFor=k=>'sisventas/ventas/'+k;
const hash=row=>{const r={...row};delete r.fbKey;return digest(r);};
function eligible(row,k,expected){
 check(row&&(!Object.hasOwn(row,'fbKey')||row.fbKey===k)&&!row._svListSummary&&!row._svPagedSummary&&
  hash(row)===expected&&!row.anulada&&!row.eliminado&&
  !['factura','notaCredito','emisionesFiscales','comprobanteEmitidoFbKey','reclamoKey','reclamoId','reclamoFbKey',
    'reclamoFBKey','presupuestoFbKey','presupuestoId','pptoFbKey','conversionId','ventaOrigenKey'].some(p=>row[p]!=null&&row[p]!==''));
}
function create({guard,store,databaseId,cutId,storage,authority}={}){
 check(typeof authority==='function'&&guard&&store&&key(databaseId)&&key(cutId));
 const archive=Backup.create({databaseId,cutId,storage});
 const bind=(actorUid,request,record)=>digest({databaseId,cutId,actorUid,request,backupHash:digest(record)});
 // Las autorizaciones se resuelven en servidor. Nunca guardar credenciales ni confiar en roles del cliente.
 async function open(context,purpose){
  async function current(){
   const grant=await authority(context,purpose),a=grant?.actor;
   check(grant?.allowed===true&&grant.databaseId===databaseId&&grant.cutId===cutId&&key(grant.sessionId)&&
    Number.isSafeInteger(grant.revision)&&grant.revision>0&&key(a?.uid)&&a.claims?.uid===a.uid&&
    !a.viewing&&(!a.realUid||a.realUid===a.uid)&&!a.claims.svPasswordChangeRequired);
   const [profile,permissions]=await Promise.all([store.read('sv_chat_roles/'+a.uid),store.read('sv_permisos/admin')]);
   check(profile?.activo===true&&profile.rol==='admin'&&permissions?.indiceVersion===2&&permissions.indiceRevision===grant.revision&&
    permissions.indiceModulos?.venta===true&&permissions.acciones?.ventas?.eliminar!==false&&
    !Object.values(permissions.bloqueados||{}).includes('venta'));
   return {actor:structuredClone(a),stamp:digest({uid:a.uid,session:grant.sessionId,profile,permissions,version:a.claims.svAccessVersion??null})};
  }
  const {actor,stamp}=await current();
  const verify=async()=>check((await current()).stamp===stamp);
  return {actor,stamp,verify};
 }
 const command=(guard,verifyActor)=>createSaleDeleteCommand({guard,store,enabled:true,verifyActor});
 async function preview(context,input){
  const {actor,stamp,verify}=await open(context,'withdraw');
  const {ventaKey,expectedHash}=input||{};
  check(key(ventaKey)&&/^[0-9a-f]{64}$/.test(expectedHash));
  const row=await store.readAsUser(pathFor(ventaKey),actor);
  eligible(row,ventaKey,expectedHash);
  const impact=await command(guard,verify).preview(actor,{ventaKey,expectedHash});
  check(['pagos','ordenes','presupuestos','agenda'].every(k=>impact[k]===0));
  await verify();
  const body=Object.freeze({id:randomUUID(),ventaKey,expectedHash});
  // El anfitrión conserva el cierre; el cliente sólo recibe referencia e impacto.
  const reference=Object.freeze({...body});
  let used=false;
  return Object.freeze({reference,impact:Object.freeze({...impact}),cancel(){used=true;},
   async confirm(freshContext){
    check(!used);used=true;
    const live=await open(freshContext,'withdraw');check(live.stamp===stamp);
    const request=digest(body),path=pathFor(ventaKey);
    const wrapped={...guard,run(op,work){
     check(op.operation==='sale-delete'&&op.uid===actor.uid&&op.mode==='user'&&op.financialAction==='ventas.eliminar'&&
      op.transportDigest===request&&op.opId===body.id&&!guard.current());
     return guard.run(op,async scope=>{
      let proof;
      async function verifyBackup(){
       const saved=await archive.read(body.id);
       check(saved&&proof&&bind(actor.uid,request,saved)===proof);
      }
      scope.beforeCommit(async()=>{await verifyBackup();await live.verify();});
      const result=await work({...scope,async update(patch){
       check(!proof&&Object.keys(patch).length===1&&patch[path]===null);
       const original=await scope.getAsUser(path);
       eligible(original,ventaKey,expectedHash);check(digest(original)===digest(row));
       const record={schema:1,id:body.id,actorUid:actor.uid,saleKey:ventaKey,request,originals:{[path]:original}};
       proof=bind(actor.uid,request,record);
       await live.verify();await archive.putIfAbsent(body.id,record);await verifyBackup();
       scope.assertActive();await scope.update(patch);
      }});
      check(proof&&result?.ok===true&&result.committed===true&&result.ventaKey===ventaKey);
      if(require('./sale-delete-targeted-evidence').isProvider(store.saleDeleteTargetedEvidence)){
       scope.beforeCommit(async({readFresh})=>{
        await require('./sale-delete-live-financial-evidence').assertAbsent({read:readFresh,exists:p=>store.exists(p)});
       });
      }
      return {...result,backupHash:proof};
     });
    }};
    await command(wrapped,live.verify).execute(live.actor,body);
    await live.verify();
    return inspect(freshContext,reference,false);
   }
  });
 }
 async function inspect(context,reference,copy){
  const {id,ventaKey,expectedHash}=reference||{};
  check(typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)&&key(ventaKey)&&/^[a-f0-9]{64}$/.test(expectedHash));
  const {actor,verify}=await open(context,copy?'restore-copy':'resolve');
  const body={id,ventaKey,expectedHash},request=digest(body);
  // 22f no expone command.resolve. Exigir el mismo cierre, autoridad y comprobante
  // en ambas variantes, sin ejecutar otra escritura ni convertir ausencia en rechazo.
  require('./sale-delete-fence').assertReady(guard,store);
  const receipt=await store.read('sv_labor_receipts/'+id);
  if(receipt===null){await verify();check(!copy);return {operationId:id,status:'pending'};}
  const status={operationId:id,status:'committed'};
  const record=await archive.read(id);
  const path=pathFor(ventaKey);
  check(status.status==='committed'&&receipt?.actorUid===actor.uid&&receipt.digest===request&&
   receipt.result?.ok===true&&receipt.result.committed===true&&receipt.result.ventaKey===ventaKey&&
   record?.actorUid===actor.uid&&record.saleKey===ventaKey&&record.request===request&&
   Object.keys(record.originals).length===1&&receipt.result.backupHash===bind(actor.uid,request,record));
  const original=record.originals[path];eligible(original,ventaKey,expectedHash);
  await verify();
  return copy?{sisventas:{ventas:{[ventaKey]:structuredClone(original)}}}:{...status,committed:true,ventaKey};
 }
 // Tras reinicio sólo sobrevive el identificador y la huella del diario laboral.
 async function lookup(context,attempt,copy){
  const {id,digest:request}=attempt||{};
  check(typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)&&/^[a-f0-9]{64}$/.test(request));
  const {actor,verify}=await open(context,copy?'restore-copy':'resolve');
  const receipt=await store.read('sv_labor_receipts/'+id);
  if(receipt===null&&!copy){await verify();return {operationId:id,status:'pending'};}
  check(receipt?.actorUid===actor.uid&&receipt.digest===request&&receipt.result?.committed===true);
  const record=await archive.read(id);
  check(record?.actorUid===actor.uid&&record.request===request&&record.saleKey===receipt.result.ventaKey);
  const body={id,ventaKey:record.saleKey,expectedHash:hash(record.originals[pathFor(record.saleKey)])};
  check(digest(body)===request);
  await verify();
  const result=await inspect(context,body,copy);
  await verify();
  return result;
 }
 return Object.freeze({resolveAttempt:(c,a)=>lookup(c,a,false),restoreAttemptCopy:(c,a)=>lookup(c,a,true),
  preview,resolve:(c,r)=>inspect(c,r,false),restoreCopy:(c,r)=>inspect(c,r,true)});
}
module.exports=Object.freeze({create});
