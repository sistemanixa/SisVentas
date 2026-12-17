'use strict';
// Synthetic SQLite only. Each transaction owns its connection until completion.
const assert=require('node:assert/strict');
const {digest:hash}=require('../../cotizador/labor-guard');
const {roots,assertActor}=require('../../cotizador/legacy-client-delete-plan-v4');
const Match=require('../../cotizador/payment-membership-matcher');
const Graph=require('../../cotizador/sale-delete-target-index');
const Payments=require('../../cotizador/payment-membership-index');
const Accounts=require('../../cotizador/client-account-projections');
const AccountModel=require('../../cotizador/client-account-projection');
const Pages=require('../../cotizador/commercial-pages-model');
const Ownership=require('../../cotizador/commercial-ownership');
const Backup=require('./client-delete-backup.cjs');

async function commercial(originals,generation){
 const sales=originals['sisventas/ventas'],payments=originals['sisventas/pagos'];
 const customers={clients:originals['sisventas/clientes'],index:originals['sisventas/clientes_unificados_indice'],
  structures:originals['sisventas/clientes_unificados']};
 const budgets=originals['sisventas/presupuestos'];
 // The synthetic directory has no aliases. Keep unassigned sales unassigned.
 // Reject unresolved attribution rather than assigning the deleting administrator.
 function owner(sale){
  const source=Ownership.ownerSource(sale,'ventas',budgets);
  if(sale.presupuestoFbKey)assert.ok(budgets[sale.presupuestoFbKey]);
  const uid=Ownership.owner(source.record,source.domain,[]);
  if(!uid)for(const field of ['responsableUid','creadaPorUid','creadoPorUid','usuarioUid','empleadoUid',
   'creadaPor','creadoPor','createdBy','usuario','empleado'])assert.ok(!Object.hasOwn(source.record,field));
  return uid||'';
 }
 const input={sales,payments,customers,budgets,owner,generation,nativeCollections:true};
 const {patch:accounts}=await Accounts.prepare(input);
 const {patch:pages}=await Pages.build(input);
 const sources=AccountModel.ROOT+'/sources/';
 for(const kind of ['sales','payments']){
  for(const key of Object.keys(input[kind])){
   const account=accounts[sources+kind+'/'+key],page=pages[Pages.ROOT+'/records/'+kind+'/'+key];
   assert.equal(account.identity.status,'linked');
   assert.ok(Object.hasOwn(customers.clients,account.identity.sourceKey));
   assert.ok(accounts[AccountModel.ROOT+'/ledgers/all/'+account.accountId]);
   if(kind==='payments'){
    const parent=accounts[sources+'sales/'+page.saleKey];
    assert.ok(page.saleKey&&parent);
    assert.equal(parent.accountId,account.accountId);
   }else{
    assert.equal(account.identity.sourceKey,page.clientRecordKey);
   }
   for(const field of kind==='sales'?['totalCents','paidCents','balanceCents','ownerUid','cancelled']:
    ['saleKey','amountCents','cancelled']){
    assert.equal(account.public[field],page[field]);
   }
  }
 }
 return {...accounts,...pages};
}
async function derive(db){
 const {originals}=snapshot(db).snapshot;
 const sources=Object.fromEntries(Graph.roots.map(r=>[r,originals[r]]));
 // Immutable test image per complete cut. Never install this rebuild on live indexes.
 const generation=hash(originals);
 const graph=await Graph.prepare(sources,{generation});
 const payments=Payments.buildIndex(originals['sisventas/pagos'],{generation,ready:true});
 return JSON.parse(JSON.stringify({...graph.patch,...payments.patch,...await commercial(originals,generation)}));
}
function image(db){
 return Object.fromEntries(db.prepare('SELECT * FROM derived').all().map(x=>[x.path,JSON.parse(x.row)]));
}
async function publish(db){
 assert.ok(db.isTransaction);
 const next=await derive(db);
 db.exec('DELETE FROM derived');
 const put=db.prepare('INSERT INTO derived VALUES(?,?)');
 for(const [p,value] of Object.entries(next))put.run(p,JSON.stringify(value));
 return next;
}
const actor={uid:'fixtureAdmin',role:'admin',impersonating:false,canDeleteClient:true,permissionRevision:4};
const scope={databaseId:'fixtureDB',cutId:'fixtureCut',clientKey:'old',uid:actor.uid,permissionRevision:actor.permissionRevision};
const initial={
 'sisventas/clientes/old':{nombre:'Cliente de prueba'},'sisventas/clientes/other':{nombre:'Otro'},
 'sisventas/ventas/v':{clienteKey:'old',total:25},'sisventas/pagos/p':{ventaKey:'v',monto:25},
 'sisventas/ordenes_trabajo/ot':{ventaKey:'v'},'sisventas/presupuestos/b':{clienteKey:'old',total:14}
};
async function seed(db){
 db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; CREATE TABLE originals(path TEXT PRIMARY KEY, row TEXT NOT NULL); CREATE TABLE requests(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE receipts(id TEXT PRIMARY KEY REFERENCES requests(id), body TEXT NOT NULL)');
 db.exec("CREATE UNIQUE INDEX one_slot ON requests(json_extract(body,'$.databaseId'),json_extract(body,'$.cutId'),json_extract(body,'$.clientKey'))");
 db.exec('CREATE TABLE derived(path TEXT PRIMARY KEY,row TEXT NOT NULL); BEGIN IMMEDIATE');
 Backup.installSchema(db);
 const insert=db.prepare('INSERT INTO originals VALUES(?,?)');
 for(const [p,row] of Object.entries(initial))insert.run(p,JSON.stringify(row));
 await publish(db);db.exec('COMMIT');
}
function snapshot(db,required=roots){
 const originals=Object.fromEntries(required.map(r=>[r,{}]));
 for(const {path:p,row} of db.prepare('SELECT * FROM originals ORDER BY path').all()){
  const i=p.lastIndexOf('/');
  originals[p.slice(0,i)][p.slice(i+1)]=JSON.parse(row);
 }
 return {actor:{...actor},snapshot:{databaseId:scope.databaseId,cutId:scope.cutId,exhaustive:true,originals}};
}
const byID=(db,id)=>db.prepare('SELECT requests.body AS request, receipts.body AS receipt FROM requests LEFT JOIN receipts USING(id) WHERE requests.id=?').get(id);

// Integrity check inside the trusted fixture store, not a signature. The
// request binds the cut, actor UID, permission revision and original snapshot.
function terminal(request,count,principal){
 assertActor(principal);
 assert.equal(principal.uid,request.uid);
 assert.equal(principal.permissionRevision,request.permissionRevision);
 assert.ok(Number.isSafeInteger(count)&&count>0);
 const body={operationId:request.operationId,clientKey:request.clientKey,status:'committed',
  committed:true,count,requestHash:hash(request)};
 return {...body,contextHash:hash({principal,body})};
}
function readEntry(db,{databaseId,cutId,clientKey,actor:principal}){
 assertActor(principal);
 const row=db.prepare("SELECT q.id,q.body AS request,r.body AS receipt FROM requests q LEFT JOIN receipts r USING(id) WHERE json_extract(q.body,'$.databaseId')=? AND json_extract(q.body,'$.cutId')=? AND json_extract(q.body,'$.clientKey')=?").get(databaseId,cutId,clientKey);
 if(!row)return null;
 const request=JSON.parse(row.request),receipt=JSON.parse(row.receipt);
 assert.equal(row.id,request.operationId);
 assert.equal(request.uid,principal.uid);
 assert.equal(request.permissionRevision,principal.permissionRevision);
 if(row.receipt!==null)assert.deepEqual(receipt,terminal(request,receipt.count,principal));
 return {request,receipt};
}
// A technical sale reference takes priority in the ordinary matcher. For
// destructive operations, a secondary business alias shared by two sales
// must not silently select either one.
function expectedRows(originals,patch){
 const expected=structuredClone(originals);
 const sales=Object.entries(originals['sisventas/ventas']).map(([fbKey,r])=>({...r,fbKey}));
 for(const path of Object.keys(patch)){
  const slash=path.lastIndexOf('/'),domain=path.slice(0,slash),key=path.slice(slash+1);
  const row=expected[domain][key];
  assert.ok(row);
  if(['sisventas/pagos','sisventas/ordenes_trabajo'].includes(domain)){
   for(const field of Match.BUSINESS_FIELDS){
    if(!Match.txtKey(row[field]))continue;
    const matches=sales.filter(s=>Match.belongsToSale({[field]:row[field]},s));
    assert.equal(matches.length,1,'shared sale reference');
    assert.ok(Object.hasOwn(patch,'sisventas/ventas/'+matches[0].fbKey));
   }
  }
  delete expected[domain][key];
 }
 return expected;
}

function provider(db,checkpoint=()=>{},currentActor=()=>actor){
 function inspect(){return {...snapshot(db),actor:structuredClone(currentActor())};}
 db.exec('PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON');
 return {
  inspect,
  reserve(request){
   assert.equal(currentActor().uid,request.uid);
   db.prepare('INSERT INTO requests VALUES(?,?)').run(request.operationId,JSON.stringify(request));
   return JSON.parse(byID(db,request.operationId).request);
  },
  async conditionalCommit({operationId,clientKey,request:reserved,decide}){
   db.exec('BEGIN IMMEDIATE');
   try{
    const entry=byID(db,operationId);
    assert.ok(entry&&!entry.receipt);
    const request=JSON.parse(entry.request),state=inspect();
    assert.deepEqual(request,reserved);
    assert.deepEqual(request,{...scope,uid:state.actor.uid,permissionRevision:state.actor.permissionRevision,operationId,clientKey,sourceHash:hash(state)});
    checkpoint('locked');
    const prior=image(db);
    assert.deepEqual(prior,await derive(db));
    const patch=decide(state);
    function abort(){
     db.exec('ROLLBACK');
     return {operationId,clientKey,status:'aborted',committed:false};
    }
    let expected;
    try{expected=expectedRows(state.snapshot.originals,patch);}catch{return abort();}
    const backup=Backup.capture(db,request,patch,prior);
    const remove=db.prepare('DELETE FROM originals WHERE path=?');
    let count=0;
    for(const [p,v] of Object.entries(patch)){
     assert.equal(v,null);assert.equal(remove.run(p).changes,1);
     if(++count===2)checkpoint('second');
    }
    const projected=await publish(db);checkpoint('derived');
    const ack={operationId,clientKey,status:'committed',committed:true};
    const receipt=terminal(request,count,state.actor);
    const seal=Backup.seal(db,backup,receipt,expected,projected);
    db.prepare('INSERT INTO receipts VALUES(?,?)').run(operationId,JSON.stringify(receipt));
    checkpoint('staged');
    // No await between the last readback and COMMIT.
    try{
     assert.deepEqual(snapshot(db).snapshot.originals,expected);
     assert.deepEqual(image(db),projected);
     assert.deepEqual(readEntry(db,{...request,actor:state.actor}),{request,receipt});
     Backup.verify(db,operationId,backup,seal);
    }catch{return abort();}
    assert.deepEqual(currentActor(),state.actor);
    db.exec('COMMIT');
    checkpoint('ack');
    return ack;
   }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
 };
}
module.exports={readEntry,provider,seed,snapshot,actor,scope,byID,initial,derive,image,publish};
