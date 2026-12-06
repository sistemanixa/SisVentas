'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const H=require('./helpers/purchase-native-runtime.cjs');
const {create}=require('../js/core/purchase-exterior-direct');
const snapshot=require('../js/core/purchase-source-snapshot.v1');
const simulator=require('../js/core/purchase-simulator-dto.v1');
const plan=require('../js/core/purchase-exterior-direct-wire.v1');
const runtime=H.prerequisites();
const expectedRules=process.env.SV_PURCHASE_RULES_SHA256;
if(!/^[a-f0-9]{64}$/.test(expectedRules||''))runtime.missing.push('SV_PURCHASE_RULES_SHA256 requerido');
const rulesHash=()=>crypto.createHash('sha256').update(require('node:fs').readFileSync(runtime.rulesBase)).digest('hex');
const legacyBackendRoot=process.env.SV_PURCHASE_LEGACY_BACKEND_ROOT;
if(!legacyBackendRoot||!require('node:fs').existsSync(legacyBackendRoot))runtime.missing.push('SV_PURCHASE_LEGACY_BACKEND_ROOT requerido');
const assertOldWriterDenied=require('./purchase-exterior-source-shape-legacy.native.cjs');
const uid='fixture_admin';
const salePath='sisventas/ventas/sale';
const stockPath='sisventas/inventario_operativo/product';
const draftPath='sv_purchase_exterior_drafts/list';
const changes='sv_purchase_changes/';
const receipts='sv_purchase_exterior_receipts/';
const readyPaths=['sv_sale_delete_relations/config/ready','sv_commercial_pages_config/ready','sv_client_accounts_config/ready'];
const legacyPaths=['sv_purchase_requests','sv_purchase_approvals','sv_purchase_approval_sources'];
const values=(native,paths)=>Promise.all(paths.map(path=>native.get(path)));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};

function writer(DB,db,hooks={}){
 const storage=new Map(),patches=[];
 const api=create({
  crypto,document:new EventTarget(),CustomEvent,fbDB:db,currentRole:'admin',currentUserUid:uid,
  fbAuth:{currentUser:{uid,getIdTokenResult:async()=>({claims:{}})}},
  PERMISOS_ROLES:{admin:{indiceRevision:1}},
  sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}
 },{snapshot,simulator,plan});
 api.install({
  ref:DB.ref,query:DB.query,orderByChild:DB.orderByChild,equalTo:DB.equalTo,limitToFirst:DB.limitToFirst,
  get:ref=>hooks.get?hooks.get(ref,()=>DB.get(ref)):DB.get(ref),
  onValue:(ref,next,error)=>DB.onValue(ref,value=>{hooks.observe?.(ref,value);next(value);},error),
  update(ref,patch){
   patches.push(structuredClone(patch));
   return hooks.update?hooks.update(ref,patch):DB.update(ref,patch);
  }
 });
 return {api,patches};
}

function data(){
 const originals=require('./helpers/purchase-preparation-native-data.cjs')(false);
 const sale=originals.ventas.sale,list=originals.listas_materiales.list;
 Object.assign(sale.items[0],{qty:10,punit:500,sub:5000,costoUnitarioCompra:100,costoTotalCompra:1000});
 Object.assign(sale,{subtotal:5000,iva:1050,total:6050,costoTotal:1000,margenPct:80,
  pagos:{previous:{monto:101}},comisionados:['fixture_admin']});
 Object.assign(list.items[0],{cantidadNecesaria:10,usarExistente:8,cantidadComprar:2,costoUnitario:100,
  origenVentaItem:structuredClone(sale.items[0])});
 Object.assign(originals.inventario_operativo.product,{general:8,enCompra:7});
 return originals;
}

const reviewed={version:6,complete:true,chosen:'remote',
 parameters:{payment:'USD',usd:1000,remoteTotalARS:0},
 rows:[{productKey:'product',code:'P1',sourceLine:0,method:'exterior',providerKey:'provider',
  provider:'Proveedor ficticio',needed:10,existing:8,qty:2,agreed:0.3}],extras:[]};

test('cierre directo S4 por SDK y proyección real, sin emisor ni aprobación',
 {timeout:240000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 assert.equal(rulesHash(),expectedRules);
 const fixture=await H.create({originals:data()});
 assert.equal(rulesHash(),expectedRules);
 const {DB,db,native}=fixture;
 try{
  const Shape=fixture.raw.require('./purchase-exterior-source-shape');
  const shapePath=Shape.recordPath(salePath);
  const put=async(path,value)=>assert.equal((await native.request(path,'PUT',value)).status,200,path);
  await put('sv_purchase_protocol/config/exteriorDirectSchema',1);
  // The real provider reader requires its existing module permission.
  // Configure the fictional administrator; production Rules are unchanged.
  await put('sv_permisos/admin/indiceModulos/proveedores',true);
  const saleBefore=await native.get(salePath);
  const initialShape=Shape.image(salePath,saleBefore);
  assert.ok(initialShape,'La venta ficticia debe ser elegible para SourceShape');
  await put(shapePath,initialShape);
  const listSourcePath='sisventas/listas_materiales/list';
  const listShape=Shape.image(listSourcePath,await native.get(listSourcePath));
  assert.ok(listShape,'La lista ficticia debe tener cobertura densa protegida');
  await put(Shape.recordPath(listSourcePath),listShape);
  await t.test('el backend histórico no puede escribir una base de costo privada',async()=>assertOldWriterDenied(fixture,legacyBackendRoot));
  const legacyBefore=await values(native,legacyPaths);
  const sourceBefore=await native.get('sisventas');
  const draftWriter=writer(DB,db);
  const saved=await draftWriter.api.saveDraft({listKey:'list',expectedRevision:0,snapshot:reviewed});
  assert.equal(saved.draftRevision,1);
  assert.deepEqual(await native.get('sisventas'),sourceBefore);
  const input={listKey:'list',expectedRevision:1,snapshot:reviewed};
  const baselinePaths=['sisventas',draftPath,'sv_purchase_changes','sv_purchase_exterior_receipts',
   'sv_purchase_pending','sv_purchase_commercial_active',shapePath,...readyPaths,...legacyPaths];
  const baseline=await values(native,baselinePaths);

  await t.test('las Rules rechazan cambios de cantidad, lote, PVP y registros incompletos',async()=>{
   const mutations=[
    ['cantidad',(patch)=>{patch[stockPath+'/reservado']+=1;}],
    ['lote histórico',(patch,id)=>{patch[receipts+id].closingPrices[0].lotCents-=1;}],
    ['PVP',(patch)=>{patch[salePath+'/items/0/punit']=10;}],
    ['registro faltante',(patch,id)=>{
     const receipt=patch[receipts+id];
     const records=receipt.records;
     const slot=Object.keys(records).at(-1);
     const removed=records[slot];
     if(Array.isArray(records))records.pop();
     else delete records[slot];
     delete receipt.proofs.records[slot];
     const [domain,key]=removed.path.split('/').slice(1);
     delete receipt.recordsByPath.sisventas[domain][key];
     delete receipt.proofs.targets[slot];
     for(const target of removed.targets){
      const prefix=target.summary?'sisventas/compras_resumen/'+domain+'/'+key:removed.path;
      const parts=(prefix+'/'+target.path).split('/');
      const parent=parts.slice(0,-1).reduce((node,part)=>node[part],receipt.targetsByPath);
      delete parent[parts.at(-1)];
     }
    }]
   ];
   for(const [label,mutate] of mutations){
    const actor=writer(DB,db,{update(ref,original){
     const patch=structuredClone(original);
     const id=Object.keys(patch).find(key=>key.startsWith(changes)).slice(changes.length);
     mutate(patch,id);
     return DB.update(ref,patch);
    }});
    await assert.rejects(actor.api.closeExteriorPurchase(input),/permission.denied/i,label);
    assert.equal(actor.patches.length,1,label);
    assert.deepEqual(await values(native,baselinePaths),baseline,label);
   }
  });

  await t.test('una escritura concurrente del borrador deja el cierre obsoleto sin efectos',async()=>{
   const arrived=deferred(),release=deferred();
   const actor=writer(DB,db,{async update(ref,patch){arrived.resolve();await release.promise;return DB.update(ref,patch);}});
   const attempt=actor.api.closeExteriorPurchase(input);
   // Observe early rejection so a failure before the barrier cannot hang the test.
   attempt.catch(()=>{});
   try{
    await Promise.race([arrived.promise,attempt.then(()=>assert.fail('Faltó retener el commit'))]);
    const fresher=writer(DB,db);
    const savedAgain=await fresher.api.saveDraft(input);
    assert.equal(savedAgain.draftRevision,2);
   }finally{release.resolve();}
   await assert.rejects(attempt,/permission.denied/i);
   assert.equal((await native.get(draftPath)).revision,2);
   assert.deepEqual(await native.get('sisventas'),sourceBefore);
   assert.deepEqual(await values(native,baselinePaths.slice(2)),baseline.slice(2));
  });

  await t.test('un ACK perdido conserva el mismo cierre y espera al proyector real',async()=>{
   const attached=deferred();
   let lost=false,skipFirstRead=false;
   const actor=writer(DB,db,{
    async update(ref,patch){
     await DB.update(ref,patch);
     lost=skipFirstRead=true;
     throw Error('ACK ficticio perdido después del commit');
    },
    get(ref,proceed){
     if(skipFirstRead&&ref.toString().includes('/'+changes)){
      skipFirstRead=false;
      throw Error('Lectura del resultado interrumpida');
     }
     return proceed();
    },
    observe(ref,value){if(ref.toString().includes('/sv_purchase_pending/')&&value.val()===true)attached.resolve();}
   });
   const finalInput={...input,expectedRevision:2};
   await assert.rejects(actor.api.closeExteriorPurchase(finalInput),/Lectura del resultado interrumpida/);
   assert.equal(lost,true);
   assert.equal(actor.api.hasPending(),true);
   assert.equal(actor.patches.length,1);
   const id=Object.keys(actor.patches[0]).find(key=>key.startsWith(changes)).slice(changes.length);
   const intent=await native.get(changes+id);
   const receipt=await native.get(receipts+id);
   assert.deepEqual([intent.schema,intent.kind,receipt.operationId,receipt.closingPrices[0].lotCents],
    [4,'exterior-close',id,60000]);
   assert.equal(Object.hasOwn(intent,'records'),false);
   assert.equal(Object.keys(receipt.records).length,4);
   assert.equal(await native.get('sv_purchase_pending/'+id),true);
   assert.equal(await native.get('sv_purchase_commercial_active'),id);
   assert.deepEqual(await values(native,readyPaths),[false,false,false]);
   const [sale,stock,draft]=await values(native,[salePath,stockPath,draftPath]);
   assert.deepEqual([sale.items[0].costoTotalCompra,sale.costoTotal,stock.general,stock.reservado,stock.enCompra],
    [1400,1400,0,10,7]);
   assert.deepEqual([sale.total,sale.subtotal,sale.iva,sale.items[0].punit,sale.pagos,sale.comisionados],
    [saleBefore.total,saleBefore.subtotal,saleBefore.iva,saleBefore.items[0].punit,saleBefore.pagos,saleBefore.comisionados]);
   assert.deepEqual([draft.status,draft.operationId,draft.revision],['committed',id,3]);
   const business=await native.get('sisventas');
   const retry=actor.api.closeExteriorPurchase(finalInput);
   retry.catch(()=>{});
   await Promise.race([attached.promise,retry.then(()=>assert.fail('El SDK confirmó antes de la proyección'))]);
   assert.equal(actor.api.hasPending(),true);
   assert.equal(actor.patches.length,1);
   assert.equal((await fixture.projector.process(id)).projected,true);
   assert.deepEqual(await retry,{committed:true,projected:true,operationId:id,draftRevision:3,kind:'exterior-close',listKey:'list'});
   assert.equal(actor.api.hasPending(),false);
   assert.equal(actor.patches.length,1);
   assert.equal(await native.get('sv_purchase_pending/'+id),null);
   assert.equal(await native.get('sv_purchase_commercial_active'),null);
   assert.deepEqual(await values(native,readyPaths),[true,true,true]);
   assert.deepEqual(await native.get(shapePath),Shape.image(salePath,sale));
   assert.deepEqual(await native.get('sisventas'),business);
   assert.deepEqual(await values(native,legacyPaths),legacyBefore);
   assert.equal((await fixture.projector.process(id)).alreadyProcessed,true);
   assert.deepEqual(await native.get(receipts+id),receipt);
  });
 }finally{t.diagnostic(JSON.stringify(await fixture.close()));assert.equal(rulesHash(),expectedRules);}
});
