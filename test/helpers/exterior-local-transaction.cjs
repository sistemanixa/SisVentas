'use strict';
// Test-only local transaction boundary. No network, server, Firebase or UI registration.
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual:eq}=require('node:util');
const {put}=require('../../cotizador/labor-guard');
const Wire=require('../../js/core/purchase-exterior-direct-wire.v1');
const Binding=require('../../js/core/product-picker-bindings');
const Snapshot=require('../../js/core/purchase-source-snapshot.v1');
const Cancel=require('../../cotizador/purchase-exterior-cancel-consumer-v4');
const get=(t,p)=>p.split('/').reduce((v,k)=>v?.[k],t)??null;
const key=k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
function check(v){if(!v)throw Object.assign(Error('Revisá la preparación y sus vínculos.'),{code:'REVIEW'});}
function open(file,seed){
 const db=new DatabaseSync(file);
 if(seed){
  db.exec('CREATE TABLE state(data TEXT NOT NULL);CREATE TABLE terminal(id TEXT PRIMARY KEY,signature TEXT NOT NULL)');
  db.prepare('INSERT INTO state VALUES (?)').run(JSON.stringify(seed));
 }
 const load=()=>JSON.parse(db.prepare('SELECT data FROM state').get().data);
 const lookup=id=>db.prepare('SELECT signature FROM terminal WHERE id=?').get(id)?.signature;
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn(load());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 const store=t=>db.prepare('UPDATE state SET data=?').run(JSON.stringify(t));
 const edit=(path,v)=>transaction(t=>store(put(t,path.split('/'),v)));
 function empty(t,k){
  check(key(k));
  const rows=get(t,'sisventas/ordenes');
  check(rows===null||typeof rows==='object'&&!Array.isArray(rows));
  for(const row of Object.values(rows||{})){
   check(row&&typeof row==='object'&&!Array.isArray(row));
   if(row.listaMaterialesId===k)throw Object.assign(Error('Orden concurrente'),{code:'REVIEW'});
  }
  return null;
 }
 function client(actor,current){
  const uid=actor.uid,version=actor.claims.svAccessVersion;
  const auth=t=>{
   check(current()&&key(uid)&&actor.uid===uid&&actor.claims.uid===uid&&version===actor.claims.svAccessVersion);
   const profile=get(t,'sv_chat_roles/'+uid),cfg=get(t,'sv_permisos/admin'),reset=get(t,'sv_access_resets/'+uid);
   check(profile?.activo===true&&profile.rol==='admin'&&cfg?.indiceVersion===2&&cfg.indiceModulos?.ordenes===true&&cfg.indiceModulos.balancecompra===true&&
    cfg.indiceModulos.detalle===true&&cfg.acciones?.ventas?.corregirCosto===true&&Number.isSafeInteger(cfg.indiceRevision)&&
    !Object.values(cfg.bloqueados||{}).length&&reset?.required!==true&&Number.isSafeInteger(version)&&version===reset?.version&&!actor.claims.svPasswordChangeRequired);
   return {profile,cfg,reset};
  };
  const sign=async req=>Snapshot.digest({uid,version,req});
  async function resolve(req){
   check(key(req.operationId));const signature=await sign(req);
   return transaction(t=>{auth(t);const saved=lookup(req.operationId);check(!saved||saved===signature);return saved?'committed':'unknown';});
  }
  async function prepare(request,expectedDiscard){
   const req=structuredClone(request),{kind,operationId,listKey}=req;
   check(expectedDiscard===undefined||kind==='cancel');
   check(key(operationId)&&key(listKey)&&['close','cancel','draft'].includes(kind));
   const before=load(),scope=auth(before),signature=await sign(req);
   check(!lookup(operationId));
   let decide;
   if(kind==='cancel'){
    const c=Cancel.create({readFresh:async p=>get(before,p),query:async spec=>empty(before,spec.equalTo),authenticatedActor:async()=>actor,current:i=>i===actor&&current(),now:Date.now});
    const plan=await c.prepare({operationId,listKey,expectedHashes:req.expectedHashes});
    // Capture draft evidence separately. The list planner owns only lists and their projections.
    const old=new Map(),read=p=>{const v=get(before,p);old.set(p,v);return v;};
    const draftPath='sv_purchase_exterior_drafts/'+listKey,counterPath='sv_purchase_exterior_draft_counters/'+listKey;
    const opPath='sv_purchase_exterior_draft_ops/'+operationId;
    for(const {equalTo:id} of plan.queries){
     const draft=read('sv_purchase_exterior_drafts/'+id),counter=read('sv_purchase_exterior_draft_counters/'+id);
     check(counter===null);
     if(id!==listKey)check(draft===null);
    }
    const draft=old.get(draftPath),revision=req.expectedRevision,sourceReadRevision=req.expectedSourceRevision;
    const discard={};
    if(draft!==null||revision!==undefined||sourceReadRevision!==undefined){
     check(Number.isSafeInteger(revision)&&revision>=0&&Number.isSafeInteger(revision+1)&&
      Number.isSafeInteger(sourceReadRevision)&&sourceReadRevision>=0&&
      get(before,'sisventas/listas_materiales/'+listKey)?._svReadRevision===sourceReadRevision&&
      (draft===null?revision===0:revision>0&&draft.schema===1&&draft.flow==='exterior-direct'&&
       draft.status==='draft'&&draft.revision===revision&&draft.sourceReadRevision===sourceReadRevision)&&read(opPath)===null);
     const kind='exterior-draft-discard',stamp={'.sv':'timestamp'};
     const inputHash=await Snapshot.digest({kind,listKey,expectedRevision:revision,expectedSourceRevision:sourceReadRevision});
     const metadata={schema:1,operationId,actorUid:uid,inputHash,sourceReadRevision};
     discard[draftPath]=null;
     discard[counterPath]={...metadata,status:'discarded',revision:revision+1,updatedAt:stamp};
     discard[opPath]={...metadata,flow:'exterior-direct',kind,listKey,beforeRevision:revision,afterRevision:revision+1,at:stamp};
    }
    if(expectedDiscard!==undefined)check(Object.keys(discard).length===3&&eq(expectedDiscard,discard));
    decide=t=>{
     for(const [p,v] of old)check(eq(get(t,p),v));
     const patch=plan.decide(new Map(plan.paths.map(p=>[p,get(t,p)])),new Map(plan.queries.map(q=>[q.equalTo,empty(t,q.equalTo)])));
     return {...patch,...discard};
    };
   }else{
    const old=new Map(),read=p=>{const v=get(before,p);old.set(p,v);return structuredClone(v);};
    const listPath='sisventas/listas_materiales/'+listKey,draftPath='sv_purchase_exterior_drafts/'+listKey;
    const source=read(listPath),draft=read(draftPath),counter=read('sv_purchase_exterior_draft_counters/'+listKey);
    check(source?.estado==='preparacion'&&Number.isSafeInteger(req.sourceRevision)&&source._svReadRevision===req.sourceRevision&&
     !counter&&Number.isSafeInteger(req.revision)&&req.revision>=0&&Number.isSafeInteger(req.revision+1)&&(draft?.revision??0)===req.revision&&
     (!draft||draft.status==='draft'&&draft.sourceReadRevision===req.sourceRevision&&draft.schema===1&&draft.flow==='exterior-direct'));
    const snapshot=req.snapshot;
    require('../../js/core/purchase-simulator-dto.v1').validate(snapshot);
    const lists=new Set([listKey,...(source.sources||[]).map(s=>s.listId)]);
    for(const id of lists)empty(before,id);
    let patch;
    if(kind==='draft'){
     check(!snapshot.exteriorAppliedAt&&!snapshot.exteriorAppliedBy);
     patch={[draftPath]:{...draft,schema:1,status:'draft',flow:'exterior-direct',sourceReadRevision:req.sourceRevision,actorUid:uid,operationId,revision:req.revision+1,updatedAt:Date.now(),simulator:snapshot}};
    }else{
     check(draft&&eq(snapshot,draft.simulator)&&!read('sv_purchase_commercial_active'));
     for(const row of [...snapshot.rows,...snapshot.extras||[]]){
      if(row.purchaseExcluded===true||row.method==='stock'||row.qty===0)continue;
      check(key(row.productKey)&&key(row.offerKey));
      const offer=read('fixtureOffers/'+row.productKey+'/'+row.offerKey);
      check(offer?.active===true&&Number.isSafeInteger(offer.expiresAt));
      const verified=Binding.exterior(offer.item,offer.detail);
      for(const field of ['productKey','code','method','providerKey','provider','offerKey','offerCode','offerLink','reference'])check(eq(row[field],verified[field]));
      check(row.manualPrice===true||verified.agreed===row.agreed);
      const provider=read('sisventas/proveedores/'+row.providerKey);
      check(provider?.activo===true&&provider.nombre===row.provider);
     }
     const input={kind:'exterior-close',listKey,snapshot,expectedRevision:req.revision,expectedSourceRevision:req.sourceRevision};
     const wire=await Wire.build({input,kind:input.kind,operationId,inputHash:await Snapshot.digest(input),
      actor:{uid,role:'admin',permissionRevision:scope.cfg.indiceRevision,accessVersion:version},read:async p=>read(p),
      query:async (p,k,id)=>{check(p==='sisventas/ordenes'&&k==='listaMaterialesId'&&lists.has(id));return empty(before,id);}});
     patch=wire.patch;
    }
    for(const p of Object.keys(patch))read(p);
    decide=t=>{
     for(const id of lists)empty(t,id);
     for(const [p,v]of old){check(eq(get(t,p),v));if(p.startsWith('fixtureOffers/'))check(v.expiresAt>Date.now());}
     return patch;
    };
   }
   return ()=>transaction(t=>{
    check(eq(auth(t),scope)&&!lookup(operationId));
    const patch=decide(t),stamp=Date.now();
    for(const [p,v]of Object.entries(patch))t=put(t,p.split('/'),JSON.parse(JSON.stringify(v,(_,x)=>eq(x,{'.sv':'timestamp'})?stamp:x)));
    store(t);db.prepare('INSERT INTO terminal VALUES (?,?)').run(operationId,signature);
    return operationId;
   });
  }
  return {prepare,resolve};
 }
 return {load,edit,client,close:()=>db.close()};
}
module.exports={open};