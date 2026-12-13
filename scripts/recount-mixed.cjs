'use strict';
const assert=require('node:assert/strict');
const {create}=require('../js/core/stock-clean-ot-adapter.v1');
const {seed}=require('./stock-clean-delivery-race.cjs');
const R=require('./v4-recount-native.cjs');
module.exports=async function mixed(emu,canonical,count,report){
 const db=structuredClone(canonical);
 db.sv_chat_roles.office={activo:true,rol:'administrativo'};
 db.sv_permisos.administrativo=seed(false).sv_permisos.admin;
 assert.deepEqual(db.sv_permisos.admin,canonical.sv_permisos.admin);
 assert.deepEqual(Object.keys(db.sv_permisos.administrativo.indiceModulos),['ordentrabajo']);
 const actor={uid:'office',role:'administrativo',permissionRevision:1,accessVersion:null,name:'Oficina'};
 async function send(patch,uid){
  const r=await emu.request('','PATCH',patch,uid);
  if(r.status===401)assert.deepEqual(await r.json(),{error:'Permission denied'});
  else {assert.equal(r.status,200);await r.body.cancel();}
  return r.status;
 }
 for(const mode of ['delivery','mixed','reverse','afterDelivery']){
  await emu.seed(db);
  const read=await emu.request(R.source,'GET',undefined,'uid');
  assert.equal(read.status,200);
  assert.deepEqual(await read.json(),db.sisventas.inventario_operativo.p);
  let ot;
  const adapter=create({capture:()=>actor,current:a=>a===actor,operationId:()=> 'delivery-001',isService:()=>false,
   async readFresh(p){
    const r=await emu.request(p,'GET',undefined,'office');
    assert.equal(r.status,200,'OT read '+p);
    return r.json();
   },
   async update(patch){
    ot=patch;
    assert.equal(patch[R.source+'/stockFlowRevision'],3);
    const pair=mode==='delivery'?[[ot,'office']]:[[count,'uid'],[ot,'office']];
    if(mode==='reverse')pair.reverse();
    const status=mode==='afterDelivery'?[await send(ot,'office'),await send(count,'uid')].reverse():await Promise.all(pair.map(args=>send(...args)));
    if(mode==='afterDelivery')assert.deepEqual(status,[401,200]);
    if(mode==='reverse')status.reverse();
    report[mode]=status;
    assert.deepEqual([...status].sort(),mode==='delivery'?[200]:[200,401]);
    if(status.at(-1)===401)throw Object.assign(Error('rejected'),{code:'PERMISSION_DENIED'});
   }});
  const h=await adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:1});
  try{await adapter.save(h,[{rowKey:'0',productKey:'p',quantity:1}]);}
  catch(e){if(report[mode]?.at(-1)!==401||e.code!=='SV_STOCK_WRITE_REJECTED')throw e;}
  const winner=report[mode].at(-1)===200?ot:count;
  const expected=structuredClone(db);
  for(const [p,v] of Object.entries(winner)){
   const keys=p.split('/'),key=keys.pop(),parent=keys.reduce((o,k)=>o[k]??={},expected);
   if(v===null)delete parent[key];else parent[key]=v;
  }
  assert.deepEqual(await emu.get('sisventas'),require('../js/core/stock-model-digest').normalizeRtdb(expected.sisventas));
 }
};
