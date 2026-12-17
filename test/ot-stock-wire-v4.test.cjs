'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createLaborGuard,put,parts,digest}=require('../cotizador/labor-guard');
const {createLaborRtdbStore}=require('../cotizador/labor-rtdb-store');
const {fixture}=require('./helpers/ot-lifecycle-fixture.cjs');
const List=require('../cotizador/record-list-model');
const path='sisventas/ordenes_trabajo/ot',main=path+'Main',index=List.index+'/ordenes_trabajo/';
const docs={notas:'n'.repeat(6000),fotos:['f'.repeat(48000)],presupuestoFbKey:'budgetA'};
const labURL='http://127.0.0.1:9064/?ns=demo-ot-lifecycle';
function transport(f,store,late,options={otStockWireLab:true},full=false){
 const commit=store.commit,metrics={patches:0,reads:0};
 const native=createLaborRtdbStore({databaseURL:labURL,...options,accessToken:async()=>'fixture',
  verifyOTDeliveryFence:async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'a'.repeat(64)}),
  fetchImpl:async(url,opts)=>{
   const p=decodeURIComponent(url.pathname.slice(1,-5));
   if(opts.method==='PATCH'){
    metrics.patches++;
    metrics.wire=JSON.parse(opts.body);
    metrics.bytes=Buffer.byteLength(opts.body);
    return {ok:true};
   }
   a.equal(opts.method,'GET');
   const key=url.searchParams.get('orderBy');
   let row=f.get(p);
   if(key)row=Object.fromEntries(Object.entries(row||{}).filter(([,v])=>v[JSON.parse(key)]===JSON.parse(url.searchParams.get('equalTo'))));
   if(p===path){metrics.reads++;if(late)row.notas='concurrente';}
   return {ok:true,json:async()=>row};
  }});
 store.commit=async(patch,lease,actor)=>{
  metrics.before=Buffer.byteLength(JSON.stringify(patch));
  await native.commit(patch,lease,actor);
  if(full){
   a.deepEqual(metrics.wire,JSON.parse(JSON.stringify(patch)));
   a.equal(metrics.patches,1);
   return commit.call(store,patch,lease,actor);
  }
  let restored=f.get(path);
  for(const [p,value]of Object.entries(metrics.wire)){
   a.notEqual(p,path);
   if(p.startsWith(path+'/'))restored=put(restored,parts(p).slice(3),value);
   else a.deepEqual(value,patch[p]);
  }
  a.deepEqual(restored,patch[path]);
  for(const p of Object.keys(patch))if(p!==path)a.ok(Object.hasOwn(metrics.wire,p));
  a.equal(metrics.reads,1);
  a.equal(metrics.patches,1);
  a.ok(metrics.bytes+50000<metrics.before);
  a.equal(metrics.wire[path+'/fotos'],undefined);
  a.equal(metrics.wire[path+'/notas'],undefined);
  await commit.call(store,patch,lease,actor);
 };
 return metrics;
}
function custody(){
 let store;
 const reads=[];
 const f=fixture('admin',{onRead:p=>reads.push(p),createLaborGuard:options=>{store=options.store;return createLaborGuard(options);}});
 const ot={...f.get(path),...docs,custodiaRendida:false,materiales:[{cod:'P-FICTICIO',productoKey:'product',vendida:2,entregada:2,instalada:0,custodiaActiva:true,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0}]};
 const parent={...ot,id:'OT-M',materiales:[]};
 f.set(path,ot);f.set(main,parent);
 f.set(index+'ot',List.summary('ordenes_trabajo',ot));
 f.set(index+'otMain',List.summary('ordenes_trabajo',parent));
 f.set(index+'_svCoverage/baselineCount',2);
 f.set('sisventas/ventas/sale/otId','otMain');
 f.set('sisventas/ventas/sale/presupuestoFbKey','budgetA');
 f.set('sisventas/inventario_operativo/product',{general:2,reservado:0,consumido:0,asignaciones:{sale:{reservado:0,consumido:0}},_svReadRevision:7});
 const body=f.body('custody',{materiales:ot.materiales.map(m=>({...m,instalada:2,custodiaClasificada:true})),custodiaRendida:true});
 return {f,store,body,reads};
}
for(const scenario of ['ok','late','primary'])test('rendición OT con venta y principal '+scenario,async t=>{
 const {f,store,body,reads}=custody();
 const before=f.get('sisventas'),metrics=transport(f,store,scenario==='late');
 const query=store.query;let passes=0;
 store.query=async(...args)=>{
  const result=await query(...args);
  if(args[0]==='sisventas/ordenes_trabajo'&&++passes===2&&scenario==='primary')result.otMain.fotos=['late'];
  return result;
 };
 const run=f.api.execute(f.identity,body);
 if(scenario==='ok'){
  await run;
  a.equal(f.get('sisventas/inventario_operativo/product/consumido'),2);
  a.deepEqual(f.get('sisventas/pagos'),before.pagos);
  a.equal(f.get(path+'/presupuestoFbKey'),'budgetA');
  t.diagnostic(JSON.stringify({before:metrics.before,bytes:metrics.bytes,primaryReads:reads.filter(p=>p===main).length,passes}));
 }else{
  await a.rejects(run);
  a.equal(metrics.patches,0);
  a.deepEqual(f.get('sisventas'),before);
 }
 a.equal(reads.filter(p=>p===main).length,0);
 a.equal(passes,2);
});
test('deshacer entrega sellada conserva notas y el stock ajeno',async t=>{
 const f=await require('./helpers/sealed-sale-local.cjs').setup(2,[3],true);
 const {apply}=require('./helpers/labor-ui-flow.cjs');
 const ot={...f.get(path),...docs};
 apply(f.state,{'sisventas/ventas/s/presupuestoFbKey':'budgetA',[path]:ot,[index+'ot']:List.summary('ordenes_trabajo',ot)});
 const metrics=transport(f,f.store,false);
 const stock='sisventas/inventario_operativo/p',other=f.get(stock+'/asignaciones/foreign');
 const api=require('../cotizador/ot-delivery').createOTDelivery({store:f.store,guard:f.guard,enabled:true,commercialPages:true});
 const body={kind:'delivery',id:'undo-demo-0001',otKey:'ot',expectedOTHash:digest(ot),changes:{undoDelivery:'delivery-test-0001'},action:'Deshacer'};
 await api.execute({uid:'u',claims:{uid:'u'}},body);
 a.equal(f.get(stock+'/general'),2);
 a.deepEqual(f.get(stock+'/asignaciones/foreign'),other);
 a.equal(f.get(path+'/deshacerEntrega'),null);
 t.diagnostic(JSON.stringify({before:metrics.before,bytes:metrics.bytes}));
});
for(const mismatch of ['presupuestoFbKey','ventaKey','conversionId'])test('origen contradictorio '+mismatch,async()=>{
 const {f,body}=custody(),before=f.get('sisventas/inventario_operativo');
 f.set(path+'/'+mismatch,'other');
 body.expectedOTHash=digest(f.get(path));
 await a.rejects(f.api.execute(f.identity,body),{code:'SV_OT_STOCK_ORIGIN'});
 a.equal(f.commits.length,0);
 a.deepEqual(f.get('sisventas/inventario_operativo'),before);
});
test('devolución utiliza los 128 caracteres de la asignación de entrega',async()=>{
 const f=fixture(),ot=f.get(path),sale=f.get('sisventas/ventas/sale'),key='s'.repeat(128);
 ot.ventaFbKey=key;
 Object.assign(ot.materiales[0],{instalada:0,devueltaPendiente:1});
 f.set(path,ot);f.set(index+'ot',List.summary('ordenes_trabajo',ot));
 f.set('sisventas/ventas/'+key,sale);
 const p='sisventas/inventario_operativo/product';
 f.set(p,{general:0,reservado:2,consumido:0,asignaciones:{[key]:{reservado:1},[key.slice(0,120)]:{reservado:1}},
  rendicionesOT:{['a'.repeat(64)]:{ot:'ot',venta:key,revision:1,instalada:0,enReserva:1,recibidas:0}}});
 await f.api.execute(f.identity,f.body('return',{materiales:[{...ot.materiales[0],devueltaPendiente:0,devuelta:1}]}));
 a.equal(f.get(p+'/asignaciones/'+key+'/reservado'),0);
 a.equal(f.get(p+'/asignaciones/'+key.slice(0,120)+'/reservado'),1);
});
test('REST predeterminado conserva la ficha completa y evita repetir la principal',async t=>{
 const f=await require('./helpers/ot-performance-fixture.cjs').create({otherCount:0,rowCount:1,prepare:data=>{
  const rows=data.sisventas.ordenes_trabajo;
  Object.assign(rows.ot,docs);
  rows.otMain={...rows.ot,id:'OT-SECOND',materiales:[]};
  const summaries=data.sisventas.listados_resumen.ordenes_trabajo;
  for(const [key,row]of Object.entries(rows))summaries[key]=List.summary('ordenes_trabajo',row);
  summaries._svCoverage.baselineCount=2;
  Object.assign(data.sisventas.ventas.sale,{otId:'otMain',presupuestoFbKey:'budgetA'});
 }});
 const bytes=Buffer.byteLength(JSON.stringify(f.get(main)));
 await f.api.execute(f.identity,f.body);
 const points=f.requests.filter(r=>r.path===main).length;
 const queries=f.requests.filter(r=>r.query?.field==='ventaFbKey'&&r.path==='sisventas/ordenes_trabajo').length;
 t.diagnostic(JSON.stringify({requests:f.requests.length,points,queries,primaryBytes:bytes,wireBytes:Buffer.byteLength(JSON.stringify(f.commits[0]))}));
 a.equal(queries,2);
 a.equal(points,0);
 a.deepEqual(f.commits[0][path].fotos,docs.fotos);
 a.equal(f.commits.length,1);
 a.deepEqual(f.get(path+'/fotos'),docs.fotos);
 a.equal(f.get('sisventas/ventas/sale/presupuestoFbKey'),'budgetA');
});
test('proyección no montada, mantenimiento incremental equivale a reconstrucción',t=>{
 const trial=require('../cotizador/ot-stock-link-trial-v4');
 const bytes=value=>Buffer.byteLength(JSON.stringify(value));
 const records={ot:{...docs,ventaFbKey:'sale',materiales:[{entregada:2}]},other:{ventaFbKey:'foreign'}};
 let image=trial.build(records,'lab');
 const costs=[];
 function change(id,after){
  const patch=trial.delta(image.coverage,id,records[id]??null,after);
  costs.push([Object.keys(patch).length,bytes(patch)]);
  if(after)records[id]=after;else delete records[id];
  for(const [p,v]of Object.entries(patch))image=put(image,parts(p),v);
  for(const k of Object.keys(image.sales))if(!Object.keys(image.sales[k]).length)delete image.sales[k];
  a.deepEqual(image,trial.build(records,'lab',image.coverage.revision));
 }
 const initial=image;
 const projected=trial.compare(initial.coverage,initial.coverage,'sale',initial.sales.sale,{ot:records.ot});
 a.deepEqual(projected,{ot:records.ot});
 a.throws(()=>trial.compare(initial.coverage,initial.coverage,'sale',{},records));
 change('ot',{...records.ot,notas:'nueva'});
 a.throws(()=>trial.compare(initial.coverage,image.coverage,'sale',image.sales.sale,records));
 a.throws(()=>trial.compare(initial.coverage,initial.coverage,'sale',initial.sales.sale,records));
 change('ot',{...records.ot,fotos:['otra']});
 change('ot',{...records.ot,materiales:[{entregada:0}]});
 change('new',{ventaFbKey:'sale'});
 change('new',{ventaFbKey:'other'});
 change('new',null);
 a.deepEqual(costs.map(x=>x[0]),[2,2,2,2,3,2]);
 t.diagnostic(JSON.stringify({full:bytes(projected),bucket:bytes(initial.sales.sale),coverage:bytes(initial.coverage),costs}));
});
for(const marker of ['stockFlowRevision','stockTransition'])for(const base of [path,'sisventas/inventario_operativo/product'])
 test('stock conjunto no admite rendición por asignaciones antiguas '+base+' '+marker,async()=>{
  const {f,body}=custody();
  f.set(base+'/'+marker,marker==='stockTransition'?{schema:1,operationId:'other'}:0);
  body.expectedOTHash=digest(f.get(path));
  const before=f.get('sisventas');
  await a.rejects(f.api.execute(f.identity,body),{code:'SV_OT_STOCK_MODEL'});
  a.deepEqual(f.get('sisventas'),before);
  a.equal(f.commits.length,0);
 });
for(const [scenario,options]of [
 ['default',{}],['false',{otStockWireLab:false}],['string',{otStockWireLab:'true'}],
 ['namespace',{otStockWireLab:true,databaseURL:'http://127.0.0.1:9064/?ns=demo-other'}],
 ['port',{otStockWireLab:true,databaseURL:'http://127.0.0.1:9460/?ns=demo-ot-lifecycle'}],
 ['remote',{otStockWireLab:true,databaseURL:'https://fixture.invalid'}]
])test('PATCH completo sin admisión explícita '+scenario,async()=>{
 const {f,store,body}=custody(),metrics=transport(f,store,false,options,true);
 await f.api.execute(f.identity,body);
 a.equal(metrics.before,metrics.bytes);
 a.deepEqual(metrics.wire[path].fotos,docs.fotos);
});
for(const scenario of ['full','fields','revoked'])test('arnés de Seguridad · '+scenario,async t=>{
 const {exercise,url}=require('./helpers/ot-wire-exercise-v4.cjs');
 const {child}=require('../cotizador/labor-guard');
 let state,revoked=false;
 const sizes=await exercise({databaseURL:url,compact:scenario!=='full',
  revocation:scenario==='revoked'?async()=>{revoked=true;}:false,
  accessToken:async()=>'fixture',loadFixture:data=>{
   state=data;
   // El almacenamiento puede devolver las propiedades en otro orden.
   const rows=data.sisventas.ordenes_trabajo;
   const paths=data.sisventas.listados_resumen.ordenes_trabajo.ot._svListAttachments;
   rows.ot=Object.fromEntries(Object.entries(rows.ot).sort(([a],[b])=>a<b?-1:a>b?1:0));
   a.notDeepEqual(List.summary('ordenes_trabajo',rows.ot)._svListAttachments,paths);
  },
  verifyOTDeliveryFence:async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)}),
  fetchImpl:async(u,opts)=>{
   const p=decodeURIComponent(u.pathname.slice(1,-5));
   let result=null;
   if(opts.method==='GET'){
    result=child(state,parts(p));
    if(u.searchParams.has('orderBy')){
     const field=JSON.parse(u.searchParams.get('orderBy')),value=JSON.parse(u.searchParams.get('equalTo'));
     result=Object.fromEntries(Object.entries(result||{}).filter(([,row])=>row[field]===value));
    }
   }else if(opts.method==='PATCH'){
    if(revoked)return {ok:false,status:403};
    for(const [k,v]of Object.entries(JSON.parse(opts.body)))state=put(state,parts(k),v);
   }else if(opts.method==='PUT')state=put(state,parts(p),JSON.parse(opts.body));
   else if(opts.method==='DELETE')state=put(state,parts(p),null);
   else a.fail();
   return {ok:true,status:200,json:async()=>result};
  }});
 t.diagnostic(JSON.stringify({scenario,sizes}));
});
