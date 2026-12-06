'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
// Parent owns ONE H.openEmulator; each fixture is freshly seeded and released.
// No issuer/approval is used. No Rules or production limit is changed.
module.exports=async function volumeBody({sourceRoot,native,runtime,update}){
 const H=require(path.join(sourceRoot,'test/helpers/purchase-native-runtime.cjs')),F=require('./purchase-exterior-volume-fixture.cjs')(sourceRoot);
 const readSDK=promise=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('SDK read exceeded 15s'),{code:'TEST_SDK_READ_TIMEOUT'})),15000);})]).finally(()=>clearTimeout(timer));};
 const put=async(f,p,v)=>{const response=await f.native.request(p,'PUT',v);assert.equal(response.status,200,p+' '+await response.text());};
 async function prepare(config){const data=F.create(config),fixture=await H.create({originals:data.originals,native,runtime});try{
  await put(fixture,'sv_purchase_protocol/config/exteriorDirectSchema',1);await put(fixture,'sv_permisos/admin/indiceModulos/proveedores',true);
  const Shape=fixture.raw.require('./purchase-exterior-source-shape');
  for(const p of ['sisventas/ventas/S','sisventas/listas_materiales/L']){const shape=Shape.image(p,await fixture.native.get(p));assert.ok(shape,p);await put(fixture,Shape.recordPath(p),shape);}
  data.draft.sourceReadRevision=(await fixture.native.get('sisventas/listas_materiales/L'))._svReadRevision??0;
  await put(fixture,'sv_purchase_exterior_drafts/L',data.draft);return{data,fixture};
 }catch(error){await fixture.close({reuse:false});throw error;}}
 const report=[];
 for(const [kind,config]of [['positive61',{rows:61}],['negative6145',{rows:76,urls:11,oldUnit:true}]]){
  const {data,fixture}=await prepare(config);let reusable=false,stopConnection=null;const started=performance.now(),connection={current:null,events:[]},sdk={started:0,settled:0};const mark=(phase,details={})=>console.log(JSON.stringify({scope:'exterior-volume',kind,phase,elapsedMs:performance.now()-started,...details}));mark('fixture-ready');
  try{const {DB,db}=fixture;stopConnection=DB.onValue(DB.ref(db,'.info/connected'),snap=>{connection.current=snap.val();connection.events.push({elapsedMs:performance.now()-started,connected:connection.current});mark('sdk-connection',{connected:connection.current});});const operationId='exterior_volume_'+kind;
   mark('wire-start');const buildOptions={read:async p=>(await readSDK(DB.get(DB.ref(db,p)))).val(),query:async(p,field,value)=>(await readSDK(DB.get(DB.query(DB.ref(db,p),DB.orderByChild(field),DB.equalTo(value),DB.limitToFirst(1))))).val(),operationId};
   if(kind==='negative6145')await assert.rejects(F.build(data,buildOptions),error=>error.code==='SV_EXTERIOR_CLOSE_REVIEW'&&/supera el tamaño admitido/.test(error.message));
   const result=await F.build(data,{...buildOptions,override:kind==='negative6145'});
   assert.equal(result.records.length,64);assert.equal(result.targetCount,kind==='positive61'?5074:6145);
   assert(Math.max(...result.records.map(row=>row.targets.length))<4096);assert(Buffer.byteLength(JSON.stringify(result.patch))<4*1024*1024);
   const patchBytes=Buffer.byteLength(JSON.stringify(result.patch));mark('wire-ready',{targets:result.targetCount,records:result.records.length,patchBytes});const before=await fixture.native.get();const send=()=>{sdk.started++;const call=sdk.started,at=performance.now();mark('sdk-send',{call,patchBytes,connected:connection.current});return DB.update(DB.ref(db),result.patch).then(value=>{sdk.settled++;mark('sdk-ack',{call,sdkMs:performance.now()-at});return value;},error=>{sdk.settled++;mark('sdk-error',{call,sdkMs:performance.now()-at,code:error?.code});throw error;});};
   if(kind==='negative6145'){
    await assert.rejects(update?update(send,{kind,stage:'limit-negative'}):send(),error=>String(error?.code).toUpperCase()==='PERMISSION_DENIED');
    assert.deepEqual(await fixture.native.get(),before,'6145 targets must leave every original, draft, receipt and index unchanged');
   }else{
    await (update?update(send,{kind,stage:'commit'}):send());fixture.metrics.sdkBusinessCommits++;
    assert.equal((await fixture.native.get('sv_purchase_exterior_receipts/'+operationId)).committed,true);
    const sale=await fixture.native.get('sisventas/ventas/S');assert.equal(sale.costoTotal,18300);assert.equal(sale.items.length,61);
    for(const field of ['total','subtotal','iva','pagos','comisionados'])assert.deepEqual(sale[field],before.sisventas.ventas.S[field]);
    for(let i=0;i<61;i++){assert.equal(sale.items[i].punit,before.sisventas.ventas.S.items[i].punit);const inv=await fixture.native.get('sisventas/inventario_operativo/product_'+i);assert.equal(inv.general,0);assert.equal(inv.reservado,1);assert.equal(inv.enCompra,0);assert.equal(inv.consumido,0);assert.equal(inv.asignaciones.S.reservado,1);}
    mark('projection-start');const projectionStart=performance.now();assert.equal((await fixture.projector.process(operationId)).projected,true);mark('projection-ack',{projectionMs:performance.now()-projectionStart});
    assert.equal(await fixture.native.get('sv_purchase_pending/'+operationId),null);assert.equal(await fixture.native.get('sv_purchase_commercial_active'),null);
    for(const p of ['sv_sale_delete_relations/config/ready','sv_commercial_pages_config/ready','sv_client_accounts_config/ready'])assert.equal(await fixture.native.get(p),true);
    const projected=await fixture.native.get();
    for(const path of ['sisventas/ventas/S','sisventas/listas_materiales/L']){const Shape=fixture.raw.require('./purchase-exterior-source-shape');assert.deepEqual(await fixture.native.get(Shape.recordPath(path)),Shape.image(path,await fixture.native.get(path)));}
    await assert.rejects(update?update(send,{kind,stage:'replay'}):send(),error=>String(error?.code).toUpperCase()==='PERMISSION_DENIED');
    assert.deepEqual(await fixture.native.get(),projected,'Retained positive receipt must not permit replay');
    assert.equal(Object.keys(await fixture.native.get('sisventas/ordenes')).length,1);
   }
   report.push({kind,records:result.records.length,targets:result.targetCount,patchBytes:Buffer.byteLength(JSON.stringify(result.patch)),maxRecordTargets:Math.max(...result.records.map(row=>row.targets.length)),metrics:structuredClone(fixture.metrics)});reusable=true;
  }finally{mark('fixture-close',{reusable,sdkStarted:sdk.started,sdkSettled:sdk.settled,pendingSDK:sdk.started-sdk.settled,connection});stopConnection?.();await fixture.close({reuse:reusable});}
 }
 return report;
};
