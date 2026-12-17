'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {coordinate}=require('./helpers/commercial-budget-port.cjs');
const {digest}=require('../cotizador/labor-guard');
const {create}=require('../cotizador/budget-sale-command-v4');
const economics=require('../js/core/sale-economics-model.v1');
const source='sisventas/presupuestos/demo',target='sisventas/ventas/ppto_demo',counter='sisventas/contadores/venta';
const req={method:'POST',url:'/',headers:{authorization:'Bearer fixture-token'}};
const other={...req,headers:{authorization:'Bearer fixture-second'}};
async function fixture(overrides={}){
 const p={id:'PP-1',estado:'aprobado',fecha:'2026-12-01',cliente:'Ficticio',clienteFbKey:'c',responsableUid:'u',
  creadorOriginalNombre:'Original',creadorOriginalUid:'u',items:[{cod:'P',qty:1,punit:100,costoUnitarioCompra:25}]};
 const b=await createCoordinatedBackend({presupuestos:{demo:p},ventas:{},contadores:{venta:9}},{secondCommercialActor:true});
 coordinate(b);
 const c={document:{addEventListener(){}}};c.window=c;
 for(const file of ['core/commercial-ownership','modules/commercial-document-controls']){
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/'+file+'.js'),'utf8'),c);
 }
 const query=(path,key,value)=>Object.fromEntries(Object.entries(b.get(path)||{}).filter(([,v])=>v[key]===value));
 const acquire=b.store.acquire;
 b.store.acquire=async lease=>{
  if(b.get('sv_labor_receipts/'+lease.opId))throw Object.assign(Error('prior'),{statusCode:403});
  return acquire(lease);
 };
 const original=b.store.query;
 b.store.query=async(path,...args)=>path==='sisventas/ventas'?query(path,...args):original(path,...args);
 // Synthetic provider only. Production requires a complete transactional index.
 const highest=()=>Math.max(0,...Object.values(b.get('sisventas/ventas')).map(v=>
  v.pptoOrigen&&v.numeroSecuencial!==true?0:Number(String(v.idOriginal||v.id||'').replace(/[^0-9]/g,''))));
 b.store.highestSaleNumber=highest;
 b.store.commitConditional=async(patch,lease,actor,conditions)=>{
  b.race?.();
  if(conditions.highest!==highest())throw Error("changed");
  for(const [key,value] of Object.entries({...conditions.points,...conditions.authority})){
   if(digest(b.get(key))!==digest(value))throw Error('changed');
  }
  for(const args of conditions.absent)if(Object.keys(query(...args)).length)throw Error('duplicate');
  await b.store.commit(patch,lease,actor);
  if(b.lose)throw Error('lost');
 };
 const options={...overrides,store:b.store,conversion:(...args)=>structuredClone(c.SVCommercialDocument.conversion(...args)),authorize:async request=>{
  const a=await b.gateway.authorize(request);
  const path='sv_chat_roles/'+a.uid;
  assert.equal(b.get(path).rol,'admin');
  return {...a,nombre:'Operador',preconditions:{[path]:b.get(path)}};
 },prepareSale:budget=>({...economics.calculate({conIva:false,items:budget.items}),cliente:budget.cliente,
   clienteFbKey:budget.clienteFbKey,fecha:budget.fecha})};
 const body={budgetKey:'demo',expectedHash:digest(p),id:'conversion_demo_0001'};
 return {b,body,cmd:create(options),restart:()=>create(options)};
}
test('single commit, indexes and read-only recovery',async()=>{
 const {b,body,cmd,restart}=await fixture();
 assert.equal((await cmd.resolve(req,body)).status,'unknown');
 const result=await cmd.execute(req,body);
 assert.equal(result.number,'#V-000010');
 assert.equal(b.get(counter),10);
 assert.equal(b.get(source).ventaFbKey,'ppto_demo');
 assert.equal(b.get(target).presupuestoFbKey,'demo');
 assert.equal(b.get(target).items[0].costoUnitarioCompra,25);
 assert.equal(b.get(target).creadorOriginalNombre,'Original');
 for(const prefix of ['sv_client_accounts/','sv_commercial_pages/','sv_client_history/','sv_labor_receipts/']){
  assert.ok(Object.keys(b.commits[0]).some(k=>k.startsWith(prefix)),prefix);
 }
 assert.deepEqual(await restart().resolve(req,body),result);
 assert.deepEqual(await restart().execute(req,body),result);
 await assert.rejects(cmd.resolve(other,body));
 await assert.rejects(cmd.execute(req,{...body,id:body.id+'2'}));
 assert.equal(b.commits.length,1);
});
test('lost response recovered after restart',async()=>{
 const {b,body,cmd,restart}=await fixture();
 b.lose=true;
 await cmd.execute(req,body).catch(()=>{});
 assert.equal((await restart().resolve(req,body)).committed,true);
 assert.equal(b.commits.length,1);
});
for(const [label,change] of Object.entries({
 projection:(s,b)=>b.state.sv_client_accounts_config.generation="changed",budget:s=>s.presupuestos.demo.obs='edited',counter:s=>s.contadores.venta++,
 collision:s=>s.ventas.ppto_demo={id:'other'},number:s=>s.ventas.alt={id:'#V-000010'},
 link:s=>s.ventas.alt={pptoFbKey:'demo'},role:(s,b)=>b.state.sv_chat_roles.u.activo=false
})){
 test('last instant '+label,async()=>{
  const {b,body,cmd}=await fixture();
  let expected;
  b.race=()=>{change(b.state.sisventas,b);expected=structuredClone(b.state);delete expected.sv_labor_guard;};
  await assert.rejects(cmd.execute(req,body),/changed|duplicate/);
  assert.deepEqual(b.state,expected);assert.equal(b.commits.length,0);
 });
}
test('simultaneous retry with a shared id returns one committed result',async()=>{
 const {b,body,cmd}=await fixture();
 const [a,c]=await Promise.all([cmd.execute(req,body),cmd.execute(req,body)]);
 assert.deepEqual(a,c);
 assert.equal(b.commits.length,1);
 assert.equal(b.get(counter),10);
 assert.equal(b.get(source).conversionEnCurso,undefined);
});
test('two operators competing for a budget cannot allocate two numbers',async()=>{
 const {b,body,cmd}=await fixture();
 const results=await Promise.allSettled([cmd.execute(req,body),cmd.execute(other,{...body,id:body.id+'2'})]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(b.commits.length,1);
 assert.equal(b.get(counter),10);
});
test('no ordinary update fallback, stale baseline and forged number rejected',async()=>{
 assert.throws(()=>create({store:{commit(){}}}),{statusCode:503});
 const {b,body,cmd}=await fixture();
 await assert.rejects(cmd.execute(req,{...body,number:123}),{statusCode:400});
 await assert.rejects(cmd.execute(req,{...body,expectedHash:'a'.repeat(64)}),{statusCode:409});
 await assert.rejects(cmd.execute({...req,headers:{}},body),{statusCode:401});
 assert.equal(b.commits.length,0);
 assert.equal(b.get(counter),9);
});
test('counter behind the commercial sequence uses the higher number',async()=>{
 const {b,cmd,body}=await fixture();
 b.state.sisventas.ventas.other={idOriginal:'V-31'};
 assert.equal((await cmd.execute(req,body)).number,'#V-000032');
 assert.equal(b.get(counter),32);
});
test('conversión agrupada conserva originales, permisos y condiciones del commit',async t=>{
 const stamp=Date.now(),fixed={now:()=>stamp,guardOptions:{now:()=>stamp,uuid:()=> 'fixture-conversion'}};
 const baseline=await fixture(fixed);
 await baseline.cmd.execute(req,baseline.body);
 for(const race of ['none','point','duplicate']){
  const {b,cmd,body}=await fixture(fixed);
  const sql=require('../cotizador/commercial-sqlite-v4').open({kind:'v4-fictional',derived:b.state,
   originals:{ventas:b.state.sisventas.ventas,listas_materiales:{},ordenes_trabajo:{},ordenesTrabajo:{},agenda:{},ordenes:{},comisiones_generacion:{}}});
  t.after(()=>sql.close());
  let checks=0;
  b.store.queryConversionAbsence=async(keys,bytes)=>{
   checks++;
   assert.equal(keys.length,4);
   if(race==='duplicate'&&checks===2)sql.apply(sql.coverage(),{'sisventas/ventas/late':{pptoFbKey:'demo'}});
   return sql.queryConversionAbsence(keys,bytes);
  };
  const paths=[],waves=[],calls={};
  for(const k of ['read','readAsUser','highestSaleNumber','query']){
   const fn=b.store[k];
   b.store[k]=async(...args)=>{calls[k]=(calls[k]||0)+1;return fn.call(b.store,...args);};
  }
  b.store.readConversionPoints=async(keys,bytes)=>{
   assert.ok(keys.length<=16);
   assert.equal(bytes,262144);
   waves.push(keys.length);
   paths.push(...keys);
   return sql.readConversionPoints(keys,bytes);
  };
  const conditional=b.store.commitConditional;
  b.store.commitConditional=async(patch,lease,actor,conditions)=>{
   for(const key of paths)assert.deepEqual(conditions.points[key],b.get(key));
   if(race==='point')b.state.sv_client_history.v1.coverage.all.ventas.revision++;
   return conditional(patch,lease,actor,conditions);
  };
  if(race!=='none'){
   await assert.rejects(cmd.execute(req,body));
   assert.equal(b.commits.length,0);
  }else{
   await cmd.execute(req,body);
   assert.equal(b.commits.length,1);
   assert.equal(calls.readAsUser,6);
   assert.equal(checks,2);
   assert.equal(calls.query,undefined);
   assert.equal(calls.highestSaleNumber,2);
   assert.equal(calls.read+paths.length,85);
   assert.deepEqual(b.commits,baseline.b.commits);
   assert.ok(calls.read+waves.length+checks+calls.readAsUser+calls.highestSaleNumber<=74);
   assert.equal(sql.stats().pointKeys,70);
   assert.equal(sql.stats().pointStatements,waves.length);
   assert.equal(sql.stats().absenceKeys,4);
   assert.equal(sql.stats().absenceStatements,2);
  }
 }
});
test('ambos alias de número y presupuesto impiden conversión y se limpian al desvincular',t=>{
 const sql=require('../cotizador/commercial-sqlite-v4').open({kind:'v4-fictional',
  originals:{ventas:{},listas_materiales:{},ordenes_trabajo:{},ordenesTrabajo:{},agenda:{},ordenes:{},comisiones_generacion:{}}});
 t.after(()=>sql.close());
 const keys=['id','idOriginal','presupuestoFbKey','pptoFbKey'].map((field,i)=>['sisventas/ventas',field,i<2?'#V-01':'pres']);
 const check=()=>sql.queryConversionAbsence(keys,262144);
 for(const [path,field,value]of keys){
  sql.apply(sql.coverage(),{[path+'/v']:{[field]:value}});
  assert.throws(check,{code:'SV_COMMERCIAL_STORAGE'});
  sql.apply(sql.coverage(),{[path+'/v/'+field]:'other'});
  assert.ok(check().every(row=>row.value===null));
 }
});
