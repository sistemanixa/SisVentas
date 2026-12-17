'use strict';const {test}=require('node:test'),assert=require('node:assert/strict'),R=require('../cotizador/sale-return-to-budget'),P=require('../cotizador/payment-membership-index'),{digest}=require('../cotizador/labor-guard');
const Transition=require('../js/core/sale-budget-transition.v1.js');
function fixture(){const sale={id:'V-FICTICIA-1',cliente:'Persona ficticia',items:[{codigo:'P',qty:1,punit:100,sub:100,costoUnitarioCompra:20}],subtotal:100,descuento:0,descuentoGeneral:0,conIva:true,iva:21,total:121},list={numero:'L',ventaFbKey:'s',estado:'preparacion',items:[{codigo:'P',cantidadComprar:1}]},budget={...Transition.toBudget(sale,{sourceFormat:'sale'}),id:'PP-FICTICIO',ventaOrigenFbKey:'s',ts:100},db={'sisventas/ventas/s':sale,'sv_chat_roles/u':{rol:'admin',activo:true},'sv_permisos/admin':{indiceVersion:2,acciones:{ventas:{moverPresupuesto:true}}}},patch={'sisventas/ventas/s':null,'sisventas/presupuestos/b':budget,'sisventas/listas_materiales/l':{...list,estado:'cancelada',exteriorCanceladoEn:100,ventaConvertidaPresupuesto:budget.id,canceladaPorUid:'u'}},checks=[],queries=[];Object.assign(db,P.buildIndex({},{generation:'fixture-generation',ready:true}).patch);const raw=async path=>{if(Object.hasOwn(db,path))return structuredClone(db[path]);const out={};for(const [key,value]of Object.entries(db))if(key.startsWith(path+'/')&&!key.slice(path.length+1).includes('/'))out[key.slice(path.length+1)]=structuredClone(value);return Object.keys(out).length?out:null;},query=async(path,field,value)=>{queries.push({path,field,value});return path==='sisventas/listas_materiales'&&field==='ventaFbKey'&&value==='s'?{l:structuredClone(list)}:{}};return {sale,list,budget,db,patch,checks,queries,raw,query,args:{actor:{uid:'u'},patch,raw,query,beforeCommit:fn=>checks.push(fn),digest}};}
test('return validates one atomic sale/budget change and preserves draft preparation as cancelled history',async()=>{const f=fixture(),before=JSON.stringify(f.db);await R.validate(f.args);assert.equal(f.checks.length,1);await f.checks[0]({readFresh:f.raw,queryFresh:f.query});assert.equal(JSON.stringify(f.db),before);assert.ok(f.queries.every(q=>q.path!=='sisventas/pagos'));assert.equal(f.patch['sisventas/listas_materiales/l'].items[0].codigo,'P');});
test('cost, total or extra deletion cannot enter the return transaction',async()=>{for(const change of ['cost','total','payment']){const f=fixture();if(change==='cost')f.budget.items[0].costoUnitarioCompra=0;if(change==='total')f.budget.total=1;if(change==='payment')f.patch['sisventas/pagos/p']=null;await assert.rejects(R.validate(f.args));}});
test('a received order, an OT, calendar activity or reserved stock blocks conversion without deleting',async()=>{for(const domain of ['ordenes_trabajo','agenda','ordenes','stock']){const f=fixture();if(domain==='stock')f.list.stockExistenteReservado=true;else{const q=f.query;f.args.query=async(...args)=>args[0]==='sisventas/'+domain?{linked:{ventaFbKey:'s'}}:q(...args);}await assert.rejects(R.validate(f.args));assert.equal(f.db['sisventas/ventas/s'].total,121);}});
test('payment lookup uses the complete membership index, including old numeric references',async()=>{const f=fixture(),payment={venta:'ANTIGUA-1',monto:1};Object.assign(f.db,P.buildIndex({p:payment},{generation:'fixture-generation',ready:true}).patch);f.db['sisventas/pagos/p']=payment;await assert.rejects(R.validate(f.args),/cobros/);});
test('new linked activity or revoked permission before commit aborts the entire return',async()=>{for(const changed of ['activity','permission']){const f=fixture();await R.validate(f.args);if(changed==='permission')f.db['sv_permisos/admin'].acciones.ventas.moverPresupuesto=false;await assert.rejects(f.checks[0]({readFresh:f.raw,queryFresh:async(...args)=>changed==='activity'&&args[0]==='sisventas/agenda'?{late:{ventaFbKey:'s'}}:f.query(...args)}));}});
test('ordinary writes do not trigger relationship queries',async()=>{await R.validate({actor:{uid:'u'},patch:{'sisventas/gastos/g':{monto:10}},raw:()=>assert.fail('unnecessary read'),query:()=>assert.fail('unnecessary query')});});
test('legacy payload without canonical metadata rejects before any final commit check',async()=>{const f=fixture();delete f.budget.transicionEconomica;await assert.rejects(R.validate(f.args),/metadatos económicos/);assert.equal(f.checks.length,0);assert.equal(f.db['sisventas/ventas/s'].total,121);assert.equal(f.db['sisventas/presupuestos/b'],undefined);});
test('return protects embedded and undetailed historical payments, including cancelled history',async()=>{
 for(const values of [{totalPagado:1},{pagado:1},{montoPagado:1},{pagos:[{monto:1}]},{pagos:{p:{monto:1,anulado:true}}},{estadoInst:'instalado'},{totalPagado:'invalid'}]){const f=fixture();Object.assign(f.sale,values);await assert.rejects(R.validate(f.args),/actividad/);}
 assert.equal(!!R.hasFlow({totalPagado:0,pagos:[],estadoInst:'pendiente_inst'}),false);
});
test('explicit return purpose cannot be used as a general absent-record read or unrelated deletion',()=>{
 const f=fixture(),budgetPath='sisventas/presupuestos/desde_venta_s',body={purpose:R.PURPOSE,kind:'atomic',value:{'sisventas/ventas/s':null,[budgetPath]:f.budget},expectedHashes:{[budgetPath]:digest(null)}};
 assert.deepEqual(R.describe(body),{salePath:'sisventas/ventas/s',budgetPath});
 for(const change of ['destination','hash','source','extra']){const forged=structuredClone(body);if(change==='destination'){forged.value['sisventas/presupuestos/another']=forged.value[budgetPath];delete forged.value[budgetPath];}if(change==='hash')forged.expectedHashes[budgetPath]=digest({});if(change==='source')forged.value['sisventas/ventas/s']={total:100};if(change==='extra')forged.value['sisventas/ctaemp/private']=null;assert.throws(()=>R.describe(forged));}
});

test('reopens the linked original, preserves its figures and rejects a duplicate or edited history',async()=>{
 const f=fixture(),salePath='sisventas/ventas/s',budgetPath='sisventas/presupuestos/original';
 Object.assign(f.sale,{presupuestoFbKey:'original',pptoOrigen:'PP-DEMO'});
 const original={id:'PP-DEMO',numero:'PP-DEMO',estado:'convertido',ventaFbKey:'s',ventaGeneradaId:f.sale.id,items:[{codigo:'P',qty:1,punit:100}],total:121,iva:21,descuento:0,audit:[{accion:'Creado'},{accion:'Convertido'}],ts:50};
 f.db[budgetPath]=original;
 delete f.patch['sisventas/presupuestos/b'];
 f.patch[budgetPath]=Transition.reopenOriginal(f.sale,original,'s','u',100);
 f.patch['sisventas/listas_materiales/l'].ventaConvertidaPresupuesto='PP-DEMO';
 const request={kind:'atomic',purpose:R.PURPOSE,value:f.patch,expectedHashes:{[salePath]:digest(f.sale),[budgetPath]:digest(original)}};
 assert.equal(R.describe(request).reopen,true);
 await R.validate(f.args);
 assert.equal(f.patch[budgetPath].id,'PP-DEMO');
 assert.equal(f.patch[budgetPath].ts,50);
 assert.deepEqual(f.patch[budgetPath].items,original.items);
 assert.deepEqual(f.patch[budgetPath].audit.slice(0,-1),original.audit);
 for(const tampering of [{total:100},{id:'PP-DUPLICADO'},{audit:[]}]){
  await assert.rejects(R.validate({...f.args,patch:{...f.patch,[budgetPath]:{...f.patch[budgetPath],...tampering}}}));
 }
 f.db[budgetPath]=f.patch[budgetPath];
 await assert.rejects(R.validate(f.args),/vínculo/);
});
for(const scenario of ['clean','empty','late-list','missing-list','revoked','paid','local-flow','bad-query','conflicting-alias','late-order']){
 test('retorno medido '+scenario,async t=>{
  const f=fixture(),trace=[];
  let active=0,peak=0,phase=0;
  const wrap=fn=>async(...args)=>{
   const row=trace[phase];active++;peak=Math.max(peak,active);
   try{
    row.calls.push(fn===f.raw?[args[0]]:args);
    const value=await fn(...args);
    row.bytes+=Buffer.byteLength(JSON.stringify(value)??'');
    return value;
   }finally{active--;}
  };
  if(scenario==='local-flow')f.sale.pagado=1;
  if(scenario==='missing-list'||scenario==='empty')delete f.patch['sisventas/listas_materiales/l'];
  const read=wrap(f.raw),query=wrap(async(path,field,value)=>{
   if(scenario==='empty')return null;
   if(scenario==='bad-query'&&field==='ventaKey')return undefined;
   if(scenario==='conflicting-alias'&&field==='ventaFbKey'&&path.endsWith('/listas_materiales'))return {l:{...f.list,numero:'otra'}};
   if(scenario==='conflicting-alias'&&field==='ventaKey'&&path.endsWith('/listas_materiales'))return {l:f.list};
   if(phase&&scenario==='late-order'&&path==='sisventas/ordenes'&&field==='ventaFbKey')return {new:{ventaFbKey:'s'}};
   const rows=await f.query(path,field,value);
   if(phase&&scenario==='late-list'&&rows.l)rows.l.numero='changed';
   return rows;
  });
  const run=async()=>{
   trace.push({calls:[],bytes:0});
   await R.validate({...f.args,raw:read,query});
   phase=1;trace.push({calls:[],bytes:0});
   if(scenario==='revoked')f.db['sv_permisos/admin'].acciones.ventas.moverPresupuesto=false;
   if(scenario==='paid'){
    const payment={ventaFbKey:'s',monto:10};
    Object.assign(f.db,P.buildIndex({p:payment},{generation:'fixture-generation',ready:true}).patch);
    f.db['sisventas/pagos/p']=payment;
   }
   await f.checks[0]({readFresh:read,queryFresh:query});
  };
  try{
   if(scenario==='clean'||scenario==='empty'){
    await run();
    assert.deepEqual(trace[0].calls.filter(x=>x.length===3).map(x=>JSON.stringify(x)).sort(),trace[1].calls.filter(x=>x.length===3).map(x=>JSON.stringify(x)).sort());
    for(const row of trace){
     assert.ok(row.calls.some(x=>x[0]===P.COVERAGE_PATH));
     assert.equal(new Set(row.calls.map(x=>JSON.stringify(x))).size,row.calls.length);
    }
    assert.equal(peak,16);
   }else await assert.rejects(run());
   assert.equal(active,0);assert.ok(peak<=16);
   if(scenario==='late-list'||scenario==='missing-list'||scenario==='late-order')assert.ok(trace.at(-1).calls.filter(x=>x.length===3).length<=16);
   if(scenario==='local-flow')assert.equal(trace[0].calls.length,2);
  }finally{
   t.diagnostic(JSON.stringify({scenario,peak,passes:trace.map(x=>({calls:x.calls.length,queries:x.calls.filter(y=>y.length===3).length,bytes:x.bytes}))}));
  }
 });
}

test('error de lectura drena la tanda y no registra un commit',async()=>{
 const f=fixture();let pending=0;
 await assert.rejects(R.validate({...f.args,raw:async p=>{
  if(p==='sisventas/ventas/s')throw Error('read denied');
  pending++;try{return await f.raw(p);}finally{pending--;}
 }}),/read denied/);
 assert.equal(pending,0);assert.equal(f.checks.length,0);assert.equal(f.queries.length,0);
});
test('la segunda pasada detecta una generación de comisiones concurrente',async()=>{
 const f=fixture();await R.validate(f.args);
 f.db['sv_commission_generation/s']={active:true};
 await assert.rejects(f.checks[0]({readFresh:f.raw,queryFresh:f.query}),/comisiones/);
});
for(const [label,path,changed] of [
 ['sale amount','sisventas/ventas/s',sale=>({...sale,total:122})],
 ['sale removed','sisventas/ventas/s',()=>null],
 ['new budget collision','sisventas/presupuestos/b',()=>({id:'preservar'})],
 ['sale audit','sisventas/ventas/s',sale=>({...sale,audit:[{accion:'Cambio posterior'}]})]
])test('final return review rejects concurrent '+label,async()=>{
 const f=fixture();
 await R.validate(f.args);
 f.db[path]=changed(f.db[path]);
 const latest=structuredClone(f.db);
 await assert.rejects(f.checks[0]({readFresh:f.raw,queryFresh:f.query}),/venta o el presupuesto/i);
 assert.deepEqual(f.db,latest);
});

for(const target of ['sisventas/ventas/s','sisventas/presupuestos/b'])test('última consulta de vínculos cambia '+target,async()=>{
 const f=fixture();
 await R.validate(f.args);
 const total=f.queries.length,reads=[];
 let done=0;
 const queryFresh=async(...args)=>{
  const rows=await f.query(...args);
  if(++done===total)f.db[target]={...f.db[target],obs:'cambio al terminar'};
  return rows;
 };
 await assert.rejects(f.checks[0]({queryFresh,readFresh:async p=>{
  if(p===target)assert.equal(done,total);
  reads.push(p);return f.raw(p);
 }}),{code:'SV_SALE_RETURN_BLOCKED'});
 assert.equal(done,total);
 assert.deepEqual(reads.slice(-2),['sisventas/ventas/s','sisventas/presupuestos/b']);
 assert.equal(f.db[target].obs,'cambio al terminar');
});
test('si falla la lectura final del destino se drena la otra lectura y no se confirma',async()=>{
 const f=fixture();await R.validate(f.args);
 let finished=false;
 await assert.rejects(f.checks[0]({queryFresh:f.query,readFresh:async p=>{
  if(p==='sisventas/presupuestos/b')throw Error('denegado');
  const value=await f.raw(p);
  if(p==='sisventas/ventas/s')finished=true;
  return value;
 }}),/denegado/);
 assert.equal(finished,true);
});

test('only an authorized sale deletion with a matching retained budget link is distinct from a return',async()=>{
 const actor={uid:'a',mode:'user',operation:'sale-delete',financialAction:'ventas.eliminar',role:'admin'};
 const retained={estado:'anulado',anulado:true,ventaRetiradaTipo:'eliminada',ventaRetiradaFbKey:'s',ventaOrigenFbKey:'s'};
 let reads=0;
 function run(who,record){return R.validate({actor:who,patch:{'sisventas/presupuestos/b':record,'sisventas/ventas/s':null},raw:async()=>{reads++;return null;}});}
 await run(actor,retained);assert.equal(reads,0);
 for(const change of [{role:'vendedor'},{mode:'system'},{operation:'x'},{financialAction:'x'}])
  await assert.rejects(run({...actor,...change},retained),/presupuesto cambió/);
 for(const change of [{estado:'activo'},{anulado:false},{ventaRetiradaTipo:'devuelta'},{ventaRetiradaFbKey:'otro'}])
  await assert.rejects(run(actor,{...retained,...change}),/presupuesto cambió/);
});
const Storage=require('../cotizador/commercial-sqlite-v4');
const linkDomains=['listas_materiales','ordenes_trabajo','ordenesTrabajo','agenda','ordenes','comisiones_generacion'];
const seed=()=>({kind:'v4-fictional',originals:Object.fromEntries(['ventas',...linkDomains].map(domain=>[domain,{}]))});
test('retorno SQL, paridad con histórico, cobertura, límites y cambio antes de confirmar',async t=>{
 for(const scenario of ['ok','late','edited','revision','coverage','oversize','tampered']){
  const f=fixture(),reference=fixture(),data=seed();
  data.originals.listas_materiales.l=f.list;
  data.originals.ordenes.foreign={ventaFbKey:'another',notes:'z'.repeat(300000)};
  const sql=Storage.open(data);
  t.after(()=>sql.close());
  const plan=sql.explain().join(' ');
  assert.match(plan,/SEARCH r USING PRIMARY KEY/);
  assert.match(plan,/SEARCH o USING PRIMARY KEY/);
  assert.doesNotMatch(plan,/SCAN [ro] /);
  f.args.readReturnIndex=(tokens,bytes)=>{
   const value=sql.readReturnIndex(tokens,bytes);
   if(scenario==='coverage')value.coverage.domains.pop();
   if(scenario==='tampered')value.rows=[];
   return value;
  };
  if(scenario==='oversize')sql.apply(sql.coverage(),{'sisventas/listas_materiales/l/notes':'z'.repeat(300000)});
  if(['coverage','oversize','tampered'].includes(scenario)){
   await assert.rejects(R.validate(f.args));
   assert.equal(f.checks.length,0);
   continue;
  }
  await R.validate(reference.args);
  await R.validate(f.args);
  assert.deepEqual(f.patch,reference.patch);
  assert.equal(f.queries.length,0);
  assert.equal(reference.queries.length,132);
  if(scenario==='late')sql.apply(sql.coverage(),{'sisventas/agenda/late':{ventaId:f.sale.id}});
  if(scenario==='edited')sql.apply(sql.coverage(),{'sisventas/listas_materiales/l/estado':'recibida'});
  if(scenario==='revision'){
   sql.apply(sql.coverage(),{'sisventas/ordenes/tmp':{ventaKey:'s'}});
   sql.apply(sql.coverage(),{'sisventas/ordenes/tmp':null});
  }
  const commit=f.checks[0]({readFresh:f.raw,queryFresh:()=>assert.fail('no reenvío')});
  if(scenario!=='ok')await assert.rejects(commit);
  else{
   await commit;
   await reference.checks[0]({readFresh:reference.raw,queryFresh:reference.query});
   assert.equal(reference.queries.length,264);
   assert.equal(sql.stats().returnStatements,2);
   assert.equal(sql.stats().returnTokens,8);
   assert.equal(sql.stats().matched,2);
  }
 }
});
for(const domain of linkDomains)test('índice nativo de altas, cambios, reemplazos y bajas en '+domain,async t=>{
 const data=seed(),sql=Storage.open(data);
 t.after(()=>sql.close());
 const path='sisventas/'+domain+'/example',tokens=[['technical','s'],['visible','V-1']];
 const read=()=>sql.readReturnIndex(tokens,262144).rows;
 const write=(key,value)=>sql.apply(sql.coverage(),{[key]:value});
 for(const [i,field]of ['ventaFbKey','ventaKey','ventaGeneradaFbKey','ventaOrigenFbKey','venta','ventaId','idVenta','nroVenta','numeroVenta','ventaNumero'].entries()){
  const value=i<4?'s':'V-1';
  const previous=sql.coverage();
  write(path,{[field]:value});
  assert.deepEqual(read(),[{domain,id:'example',row:{[field]:value}}]);
  assert.throws(()=>sql.apply(previous,{[path]:null}));
  write(path+'/'+field,'other');
  assert.deepEqual(read(),[]);
  write(path+'/'+field,value);
  assert.equal(read().length,1);
  write(path,{ventaKey:'s',ventaFbKey:'s',ventaId:'V-1'});
  assert.equal(read().length,1);
  write(path+'/ventaId',null);
  assert.equal(read().length,1);
  write(path,null);
  assert.deepEqual(read(),[]);
 }
 const rev=sql.coverage();
 assert.throws(()=>sql.apply(rev,{[path]:{ventaKey:'s'},'sisventas/agenda':null}));
 assert.deepEqual(sql.coverage(),rev);
 assert.deepEqual(read(),[]);
});
test('histórico con ámbito incompleto no genera cobertura',()=>{
 const data=seed();
 delete data.originals.ordenesTrabajo;
 assert.throws(()=>Storage.open(data),{code:'SV_COMMERCIAL_STORAGE'});
});
