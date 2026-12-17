'use strict';

const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const crypto=require('node:crypto'),{createRequire}=require('node:module');
const H=require('./helpers/purchase-native-runtime.cjs');
const pdf=require('./helpers/purchase-example-pdf.cjs');
const {create}=require('../js/core/purchase-exterior-direct');
const Snapshot=require('../js/core/purchase-source-snapshot.v1');
const Simulator=require('../js/core/purchase-simulator-dto.v1');
const runtime=H.prerequisites();
const uid='fixture_admin',readonly='fixture_administrativo';
const draftPath='sv_purchase_exterior_drafts/list',ops='sv_purchase_exterior_draft_ops/';
const isolated=['sisventas','sv_purchase_requests','sv_purchase_approvals','sv_purchase_approval_sources',
 'sv_purchase_changes','sv_purchase_pending','sv_purchase_receipts','sv_purchase_head','sv_purchase_commercial_active',
 'sv_sale_delete_relations','sv_commercial_pages_config','sv_client_accounts_config'];
const input={listKey:'list',expectedRevision:0,snapshot:{version:6,complete:false,parameters:{usd:1000}}};
const getMap=async native=>Object.fromEntries(await Promise.all(isolated.map(async key=>[key,await native.get(key)])));

function writer(DB,db,{identity=uid,role='admin',onGet,onUpdate}={}){
 const save=new Map(),patches=[];
 const deps={
  crypto,document:new EventTarget(),CustomEvent,fbDB:db,currentRole:role,currentUserUid:identity,
  fbAuth:{currentUser:{uid:identity,getIdTokenResult:async()=>({claims:{}})}},
  PERMISOS_ROLES:{[role]:{indiceRevision:1}},
  sessionStorage:{getItem:key=>save.get(key)??null,setItem:(key,value)=>save.set(key,value),removeItem:key=>save.delete(key)}
 };
 const sdk={
  ref:DB.ref,onValue:DB.onValue,query:DB.query,orderByChild:DB.orderByChild,equalTo:DB.equalTo,limitToFirst:DB.limitToFirst,
  get:ref=>onGet?onGet(ref,()=>DB.get(ref)):DB.get(ref),
  async update(ref,patch){
   patches.push(structuredClone(patch));
   return onUpdate?onUpdate(ref,patch,()=>DB.update(ref,patch)):DB.update(ref,patch);
  }
 };
 const api=create(deps,{snapshot:Snapshot,simulator:Simulator});
 api.install(sdk);
 return {api,patches};
}

test('SDK de borradores guarda y descarta con CAS, PDF y confirmación recuperada, sin proyector',
 {timeout:360000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
  const originals=require('./helpers/purchase-preparation-native-data.cjs')(false);
  originals.listas_materiales.list_cas={...structuredClone(originals.listas_materiales.list),numero:'LM-CAS',ventaFbKey:'sale_cas',ventaId:'V-CAS'};
  originals.ventas.sale_cas={...structuredClone(originals.ventas.sale),id:'V-CAS',listaMaterialesId:'list_cas'};
  const fixture=await H.create({originals});
  const {DB,db,native}=fixture;
  const load=createRequire(process.env.SV_FIREBASE_TEST_PACKAGE||'C:/SisVentas/tmp/firebase-security-tools/package.json');
  const App=load('firebase/app');
  let app,otherDb;
  try{
   for(const [key,value] of [
    ['sv_purchase_protocol/config/exteriorDirectSchema',1],
    ['sv_chat_roles/'+readonly,{activo:true,rol:'administrativo'}],
    ['sv_permisos/administrativo',{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true}}]
   ])assert.equal((await native.request(key,'PUT',value)).status,200);
   const before=await getMap(native);
   assert.equal(await native.get(draftPath),null);
   const bytes=pdf(),sha=crypto.createHash('sha256').update(bytes).digest('hex');
   const file={id:sha,name:'Cotizacion ficticia.pdf',size:bytes.length,mime:'application/pdf',
    data:'data:application/pdf;base64,'+bytes.toString('base64'),analyzedAt:Date.now(),type:'cotizacion'};
   const payload={...input,documents:{[sha]:file}};

   await t.test('guardar con ACK incierto y descartar borra el PDF y permite una preparación nueva sin tocar sisventas',async()=>{
    const unknownType=writer(DB,db,{async onUpdate(ref,patch){
     const invalid=structuredClone(patch);
     invalid[draftPath].documents[sha].type='desconocido';
     return DB.update(ref,invalid);
    }});
    await assert.rejects(unknownType.api.saveDraft(payload),/permission.denied/i);
    assert.equal(unknownType.patches.length,1);
    assert.equal(await native.get(draftPath),null);
    assert.equal(await native.get('sv_purchase_exterior_draft_ops'),null);
    assert.deepEqual(await getMap(native),before);
    let lost=false,skipReceiptRead=false;
    const holder=writer(DB,db,{
     async onUpdate(_ref,_patch,proceed){
      await proceed();
      if(!lost){lost=true;skipReceiptRead=true;throw Error('ACK ficticio perdido tras commit real');}
     },
     onGet(ref,proceed){
      if(skipReceiptRead&&ref.toString().includes('/'+ops)){
       skipReceiptRead=false;throw Error('Primera lectura del resultado interrumpida');
      }
      return proceed();
     }
    });
    await assert.rejects(holder.api.saveDraft(payload),/Primera lectura del resultado interrumpida/);
    assert.equal(lost,true);
    assert.equal(holder.api.hasPending(),true);
    assert.equal(holder.patches.length,1);
    const id=Object.keys(holder.patches[0]).find(key=>key.startsWith(ops)||key==='sv_purchase_exterior_draft_counters/list').slice(ops.length);
    const saved=await holder.api.saveDraft(payload);
    assert.deepEqual([saved.committed,saved.operationId,saved.draftRevision],[true,id,1]);
    assert.equal(holder.api.hasPending(),false);
    assert.equal(holder.patches.length,1);
    const draft=await native.get(draftPath);
    assert.equal(draft.status,'draft');
    assert.equal(draft.revision,1);
    assert.deepEqual(draft.documents[sha],file);
    assert.equal((await native.get(ops+id)).afterRevision,1);
    assert.deepEqual(await getMap(native),before);

    const discarded=await holder.api.discardDraft({listKey:'list',expectedRevision:1});
    const discardedDoc=await native.get(draftPath);
    assert.deepEqual([discarded.committed,discarded.draftRevision,discardedDoc],[true,2,null]);
    const counter=await native.get('sv_purchase_exterior_draft_counters/list');assert.equal(counter.revision,2);assert.equal(counter.status,'discarded');assert.equal(counter.simulator,undefined);assert.equal(counter.documents,undefined);
    assert.equal(holder.patches.length,2);
    await assert.rejects(DB.update(DB.ref(db),holder.patches[0]),/permission.denied/i);
    const reopened=await holder.api.captureDraft({listKey:'list'});assert.equal(reopened.draft,null);assert.equal(reopened.revision,2);
    const newSave=await holder.api.saveDraft({...input,expectedRevision:2,snapshot:{...input.snapshot,parameters:{usd:1500,busOutbound:100,busReturn:120,airportOutbound:20,airportReturn:30,parking:10,foodTotal:60,days:2}}});assert.equal(newSave.draftRevision,3);const newDoc=await native.get(draftPath);assert.equal(newDoc.documents,undefined);assert.equal(newDoc.simulator.parameters.busReturn,120);
    for(const patch of holder.patches)assert.ok(Object.keys(patch).every(key=>key===draftPath||key.startsWith(draftPath+'/')||key.startsWith(ops)||key==='sv_purchase_exterior_draft_counters/list'));
    assert.deepEqual(await getMap(native),before);
   });

   await t.test('eliminar preparación borra sus datos y conserva la lista de venta disponible para reunir',async()=>{
    const api=writer(DB,db).api;await api.discardDraft({listKey:'list',expectedRevision:3});
    const beforeList=await native.get('sisventas/listas_materiales/list'),beforeSales=await native.get('sisventas/ventas'),beforeInv=await native.get('sisventas/inventario_operativo');
    const racing=writer(DB,db).api;await assert.rejects(fixture.commit('discard-preparation',{listKey:'list'},'sisventas/listas_materiales/list',{operationId:'native_discard_race_123',beforeSdk:async()=>{await racing.saveDraft({...input,expectedRevision:4,snapshot:{...input.snapshot,parameters:{usd:1600,parking:20}}});}}),/permission.denied/i);
    assert.deepEqual(await native.get('sisventas/listas_materiales/list'),beforeList);assert.deepEqual(await native.get('sisventas/ventas'),beforeSales);assert.equal((await native.get(draftPath)).revision,5);await racing.discardDraft({listKey:'list',expectedRevision:5});
    await fixture.commit('discard-preparation',{listKey:'list'},'sisventas/listas_materiales/list');
    const afterList=await native.get('sisventas/listas_materiales/list');assert(afterList);assert.deepEqual(afterList.items,beforeList.items);assert.equal(afterList.ventaFbKey,beforeList.ventaFbKey);assert.equal(afterList.simuladorParaguay,undefined);assert.equal(afterList.compraConjuntaId,undefined);assert.equal(await native.get(draftPath),null);assert.deepEqual(await native.get('sisventas/ventas'),beforeSales);assert.deepEqual(await native.get('sisventas/inventario_operativo'),beforeInv);
   });
   await t.test('Rules reales rechazan CAS caduco, Administrativo y lectura del resultado de otro UID',async()=>{
    const baseline=await getMap(native);
    let release,arrive;
    const gate=new Promise(resolve=>{release=resolve;});
    const holding=new Promise(resolve=>{arrive=resolve;});
    const stale=writer(DB,db,{onUpdate:async(_ref,_patch,proceed)=>{arrive();await gate;return proceed();}});
    const other=writer(DB,db);
    const raceInput={...input,listKey:'list_cas'};
    const attempt=stale.api.saveDraft(raceInput);
    try{
     await Promise.race([holding,attempt.then(()=>assert.fail('La escritura no se retuvo'))]);
     const fresh=await other.api.saveDraft({...raceInput,snapshot:{...input.snapshot,parameters:{usd:1100}}});
     assert.equal(fresh.draftRevision,1);
    }finally{release();}
    await assert.rejects(attempt,/permission.denied/i);
    const doc=await native.get('sv_purchase_exterior_drafts/list_cas');
    assert.equal(doc.revision,1);
    assert.equal(doc.simulator.parameters.usd,1100);
    assert.equal(stale.api.hasPending(),false);
    const staleId=Object.keys(stale.patches[0]).find(key=>key.startsWith(ops)).slice(ops.length);
    assert.equal(await native.get(ops+staleId),null);

    app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'draft-role-qa-'+crypto.randomUUID());
    otherDb=DB.getDatabase(app);
    DB.connectDatabaseEmulator(otherDb,'127.0.0.1',Number(new URL(native.base).port),
     {mockUserToken:{sub:readonly,user_id:readonly}});
    const adminRead=writer(DB,otherDb,{identity:readonly,role:'administrativo'});
    assert.equal((await adminRead.api.captureDraft({listKey:'list_cas'})).draft.revision,1);
    await assert.rejects(adminRead.api.discardDraft({listKey:'list_cas',expectedRevision:1}),{code:'SV_PURCHASE_SESSION'});
    assert.equal(adminRead.patches.length,0);
    // Prepare a valid discard patch as admin, then send the exact patch type with
    // the readonly SDK identity so denial comes from Rules, independently of UI.
    const readonlyAttempt=writer(DB,db,{async onUpdate(_ref,patch){
     const scoped=Object.fromEntries(Object.entries(patch).map(([key,value])=>[
      key,key.endsWith('/actorUid')?readonly:key.startsWith(ops)?{...value,actorUid:readonly}:value
     ]));
     throw await DB.update(DB.ref(otherDb),scoped).then(()=>Error('Rules permitieron el descarte de otro rol'),error=>error);
    }});
    await assert.rejects(readonlyAttempt.api.discardDraft({listKey:'list_cas',expectedRevision:1}),/permission.denied/i);
    assert.equal((await native.get('sv_purchase_exterior_drafts/list_cas')).status,'draft');
    await assert.rejects(DB.get(DB.ref(otherDb,ops+doc.operationId)),/permission.denied/i);
    assert.deepEqual(await getMap(native),baseline);
   });
  }finally{
   try{if(otherDb)DB.goOffline(otherDb);if(app)await App.deleteApp(app);}
   finally{t.diagnostic(JSON.stringify(await fixture.close()));}
  }
 });
