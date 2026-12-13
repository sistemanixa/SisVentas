'use strict';
const assert=require('node:assert/strict');
const R=require('./v4-recount-native.cjs');
const {normalizeRtdb}=require('../js/core/stock-model-digest');
const product='sisventas/productos/p';
const get=(db,p)=>p.split('/').reduce((v,k)=>v?.[k],db)??null;
async function seed(canonical,mirror=false){
 const s=structuredClone(canonical.sisventas);
 delete s.inventario_operativo.p;
 delete s.compras_resumen;
 const raw=require('../test/helpers/purchase-raw-loader.cjs').create(require('node:path').join(__dirname,'../cotizador'));
 const db=await require('../test/helpers/purchase-native-runtime.cjs').seed(raw,s,'uid');
 if(mirror)db.sisventas.compras_resumen.inventario_operativo.p=structuredClone(canonical.sisventas.compras_resumen.inventario_operativo.p);
 return normalizeRtdb(db);
}
function expected(db,patch){
 const out=structuredClone(db);
 for(const [p,v] of Object.entries(patch)){
  const keys=p.split('/'),k=keys.pop();
  keys.reduce((o,i)=>o[i]??={},out)[k]=v;
 }
 return out.sisventas;
}
async function prepareInitial(canonical,n){
 const db=await seed(canonical),cmd={...R.command(n,Date.now()),expectedGeneral:0,expectedRevision:null,
  expectedReadRevision:null,expectedReadOperation:null};
 const reads=[],stop=Error('CAPTURE_ONLY');let patch;
 const save=R.client(db,n,async p=>{reads.push(p);return get(db,p);},async x=>{
  assert.equal(patch,undefined);patch=x;throw stop;
 },true);
 await assert.rejects(save(cmd),e=>e===stop);
 assert.ok(reads.includes(product));
 const values={general:cmd.count,stockFlowRevision:1,_svReadRevision:1,_svReadOperation:cmd.id};
 const event={tipo:'conteo_oficina',cantidadAnterior:0,cantidadContada:cmd.count,diferencia:cmd.count,
  motivo:cmd.reason,usuarioUid:cmd.uid,usuario:cmd.user,fecha:cmd.ts};
 const want={[R.source+'/actualizadoEn']:cmd.ts,[R.source+'/ajustesConteo/'+cmd.id]:event};
 for(const p of [R.source,R.summary])for(const [k,v] of Object.entries(values))want[p+'/'+k]=v;
 assert.deepEqual(patch,want);
 return {cmd,patch};
}
async function runInitial(emu,canonical,report){
 const db=await seed(canonical),partial=await seed(canonical,true);
 const a=await prepareInitial(canonical,1),b=await prepareInitial(canonical,2);
 assert.notEqual(a.cmd.id,b.cmd.id);
 const read=async p=>{
  const r=await emu.request(p,'GET',undefined,'uid');
  assert.equal(r.status,200,'lectura '+p+' HTTP '+r.status);
  return r.json();
 };
 async function send(patch){
  const r=await emu.request('','PATCH',patch,'uid');
  if(r.status===401)assert.deepEqual(await r.json(),{error:'Permission denied'});
  else{assert.equal(r.status,200);await r.body?.cancel();}
  return r.status;
 }
 await emu.seed(partial);
 assert.equal(await read(R.source),null);
 assert.deepEqual(await read(R.summary),get(partial,R.summary));
 let attempts=0;
 const blocked=R.client(db,1,read,async()=>{attempts++;},true);
 await assert.rejects(blocked(a.cmd),{code:'SV_OPERATIONAL_CONFLICT'});
 assert.equal(attempts,0);
 report.mirror=await send(a.patch);
 assert.equal(report.mirror,401);
 assert.deepEqual(await emu.get('sisventas'),partial.sisventas);
 await emu.seed(db);
 let writes=0;
 const save=R.client(db,1,read,async patch=>{
  assert.equal(++writes,1);assert.deepEqual(patch,a.patch);
  report.create=await send(patch);
  assert.equal(report.create,200);
  throw Error('Acuse perdido tras alta confirmada');
 },true);
 for(let i=0;i<2;i++){
  const result=await save(a.cmd);
  assert.equal(result.committed,true);assert.equal(result.value.general,a.cmd.count);
 }
 assert.equal(writes,1);report.writes=writes;
 const after=expected(db,a.patch);
 assert.deepEqual(await emu.get('sisventas'),after);
 report.replay=await send(a.patch);
 assert.equal(report.replay,401);
 assert.deepEqual(await emu.get('sisventas'),after);
 await emu.seed(db);
 report.sameSKU=await Promise.all([send(a.patch),send(b.patch)]);
 assert.deepEqual([...report.sameSKU].sort(),[200,401]);
 const winner=report.sameSKU[0]===200?a:b;
 assert.deepEqual(await emu.get('sisventas'),expected(db,winner.patch));
 report.winningCount=winner.cmd.count;
}
module.exports={prepareInitial,runInitial,seed};
