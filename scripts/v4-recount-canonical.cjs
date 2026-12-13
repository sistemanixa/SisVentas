'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const R=require('./v4-recount-native.cjs');
const Purchases=require('../test/helpers/purchase-native-runtime.cjs');
const Raw=require('../test/helpers/purchase-raw-loader.cjs');
const OT=require('../js/core/stock-clean-ot-adapter.v1');
const Lists=require('../js/core/record-list-model');
const row=(db,p)=>p.split('/').reduce((v,k)=>v?.[k],db);
async function fixtures(){
 const original=R.seed(),s=original.sisventas;
 const order={fbKey:'ot',id:'OT-FICTICIA-ot',estado:'en_proceso',stockFlowRevision:1,
   materiales:[{productoKey:'p',cod:'P-FIC',vendida:4,entregada:2,instalada:0,
    devueltaPendiente:0,devuelta:0,custodiaActiva:true,costoUnitario:37,enTecnico:0,danada:0,faltante:0}]};
 s.ordenes_trabajo={ot:order};
 s.listados_resumen={ordenes_trabajo:{ot:Lists.summary('ordenes_trabajo',order)}};
 const raw=Raw.create(path.join(__dirname,'../cotizador'));
 const seeded=await Purchases.seed(raw,s,'uid');
 const canonical=require('../js/core/stock-model-digest').normalizeRtdb(seeded);
 assert.deepEqual(canonical.sv_permisos,seeded.sv_permisos);
 const negative=structuredClone(canonical);
 negative.sv_permisos=original.sv_permisos;
 assert.deepEqual(Object.keys(negative.sv_permisos.admin.indiceModulos),['ordenes']);
 assert.deepEqual(canonical.sisventas,negative.sisventas);
 return {canonical,negative};
}
async function delivery(db,read,send){
 const actor={uid:'uid',role:'admin',permissionRevision:db.sv_permisos.admin.indiceRevision,accessVersion:null,name:'Ficticio'};
 const client=OT.create({capture:()=>actor,current:a=>a===actor,operationId:()=> 'delivery-001',
  isService:()=>false,readFresh:read,update:send});
 const h=await client.prepare({otKey:'ot',kind:'delivery',expectedRevision:1});
 return client.save(h,[{rowKey:'0',productKey:'p',quantity:1}]);
}
async function offline(){
 const {canonical,negative}=await fixtures();
 const before=structuredClone(canonical),stock=row(canonical,R.source);
 const a=await R.prepare(canonical,1,1710000000000),b=await R.prepare(canonical,2,1710000000001);
 const stop=Error('CAPTURE_ONLY');
 let ot;
 await assert.rejects(delivery(canonical,async p=>structuredClone(row(canonical,p)),async p=>{ot=p;throw stop;}),
  {code:'SV_STOCK_WRITE_UNCONFIRMED'});
 assert.equal(ot[R.source+'/general'],stock.general-1);
 for(const key of ['stockFlowRevision','_svReadRevision']){
  assert.equal(a.patch[R.source][key],stock[key]+1);
  assert.equal(b.patch[R.source][key],stock[key]+1);
  assert.equal(ot[R.source+'/'+key],stock[key]+1);
  assert.equal(ot[R.summary+'/'+key],stock[key]+1);
 }
 assert.deepEqual(before,canonical);
 return {negativeModules:Object.keys(negative.sv_permisos.admin.indiceModulos),
  canonicalModules:Object.keys(canonical.sv_permisos.admin.indiceModulos),general:stock.general,
  planned:[a.patch[R.source].general,b.patch[R.source].general,ot[R.source+'/general']],
  physical:[stock.stockFlowRevision,stock.stockFlowRevision+1],operational:[stock._svReadRevision,stock._svReadRevision+1],
  native:'NOT_RUN'};
}
async function negativeControl(emu,db){
 await emu.seed(db);
 const response=await emu.request(R.source,'GET',undefined,'uid');
 assert.equal(response.status,401,'El control de solo órdenes no reprodujo el rechazo');
 assert.deepEqual(await response.json(),{error:'Permission denied'});
 assert.deepEqual(await emu.get('sisventas'),db.sisventas);
 return response.status;
}
async function attempt(emu,db,race){
 await emu.seed(db);
 async function read(p){
  const response=await emu.request(p,'GET',undefined,'uid');
  assert.equal(response.status,200,'Lectura no confirmada '+p);
  return response.json();
 }
 const initial=await read(R.source);
 assert.deepEqual(initial,row(db,R.source));
 const count=race?await R.prepare(db,1,Date.now()):null;
 let results;
 try{
  await delivery(db,read,async ot=>{
   assert.equal(ot[R.source+'/stockFlowRevision'],initial.stockFlowRevision+1);
   const batches=race?[count.patch,ot]:[ot];
   results=await Promise.all(batches.map(async patch=>{
    const r=await emu.request('','PATCH',patch,'uid');
    if(r.status===401)assert.deepEqual(await r.json(),{error:'Permission denied'});
    else{assert.equal(r.status,200);await r.body?.cancel();}
    return r.status;
   }));
   if(results.at(-1)===401)throw Object.assign(Error('OT no confirmada'),{code:'PERMISSION_DENIED'});
  });
 }catch(e){if(!race||results?.[1]!==401||e.code!=='SV_STOCK_WRITE_REJECTED')throw e;}
 assert.deepEqual([...results].sort(),race?[200,401]:[200]);
 const after=await emu.get('sisventas'),win=race&&results[0]===200;
 for(const product of [after.inventario_operativo.p,after.compras_resumen.inventario_operativo.p]){
  assert.equal(product.general,win?7:4);
  assert.equal(product.stockFlowRevision,initial.stockFlowRevision+1);
  assert.equal(product._svReadRevision,initial._svReadRevision+1);
  assert.equal(product._svReadOperation,win?count.patch[R.source]._svReadOperation:'delivery-001');
  assert.equal(product.enCompra,2);
 }
 assert.deepEqual(after.inventario_operativo.p.ajustesConteo,win?count.patch[R.source].ajustesConteo:undefined);
 for(const table of [after.ordenes_trabajo,after.listados_resumen.ordenes_trabajo])
  assert.equal(table.ot.materiales[0].entregada,win?2:3);
 assert.equal(after.ordenes_trabajo.ot.materiales[0].costoUnitario,37);
 return {http:results,balance:after.inventario_operativo.p.general};
}
async function run(emu,report){
 const {canonical,negative}=await fixtures();
 report.negative=await negativeControl(emu,negative);
 await emu.seed(canonical);
 let denied;
 try { report.positive=await R.run(emu,canonical); }
 catch(e){
  if(!e.message.startsWith('RECOUNT_POSITIVE_NOT_CONFIRMED HTTP 401'))throw e;
  denied=e;
  report.positive=e.message;
 }
 if(denied){
  report.concurrencyProven=false;
  const ot=require('./stock-clean-delivery-race.cjs');
  for(const two of [false,true]){
   await ot.race(emu,two);
   report[two?'twoOT':'sameOT']='PASS';
  }
  const separate=structuredClone(canonical);
  separate.sv_permisos=ot.seed(false).sv_permisos;
  report.otOnlyDelivery=await attempt(emu,separate,false);
  report.otOnlyRace=await attempt(emu,separate,true);
  throw denied;
 }
 report.delivery=await attempt(emu,canonical,false);
 report.race=await attempt(emu,canonical,true);
 report.concurrencyProven=true;
}
async function main(){
 const [mode,file]=process.argv.slice(2);
 assert.ok(['--prepare','--native'].includes(mode));
 const bytes=R.verifyFile(file);
 const prepared=await offline();
 if(mode==='--prepare'){console.log(JSON.stringify({bytes,...prepared}));return;}
 const native=require('../test/helpers/ot-fields-native-rules-fixture.cjs');
 process.env.SV_OT_FIELDS_RULES_BASE=path.resolve(file);
 const runtime={...native.prerequisites(),rulesSetupTimeoutMs:120000};
 assert.equal(runtime.missing.length,0);
 const emu=await native.create({runtime,exactRules:true});
 const report={bytes,compileMs:Math.round(emu.rulesCompileMs),negative:'NOT_RUN',positive:'NOT_CONFIRMED',
  delivery:'NOT_CONFIRMED',race:'NOT_RUN'};
 try{await run(emu,report);}
 catch(e){report.failure=e.message.slice(0,250);process.exitCode=1;}
 finally{await emu.close();console.log(JSON.stringify(report));}
}
module.exports={fixtures,offline,run};
if(require.main===module)main().catch(e=>{console.error(e.message.slice(0,240));process.exitCode=1;});
