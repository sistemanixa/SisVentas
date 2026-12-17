'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {Readable}=require('node:stream');
const {functionSource}=require('./helpers/app-functions.cjs');
const Port=require('./helpers/commercial-budget-port.cjs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const path='sisventas/presupuestos/demo',counter='sisventas/contadores/venta';
const base={id:'PP-1',estado:'aprobado_int',fecha:'2026-12-01',cliente:'Cliente ficticio',clienteFbKey:'c',responsableUid:'u',creadorOriginalUid:'u',creadorOriginalNombre:'Autor original',audit:[{accion:'Alta'}]};
async function fixture(enabled=true,coordinated=enabled,empty=false,secondCommercialActor=false,source=base){
 const backend=await createCoordinatedBackend({ventas:{},presupuestos:empty?{}:{demo:source},contadores:{venta:9}},{secondCommercialActor});
 if(coordinated)Port.coordinate(backend);
 const writes=[],handle=Port.create({backend,enabled,writes});
 async function realFetch(url,options){
  a.equal(url,'/fixture-budget-sdk-transaction');
  const req=Readable.from([Buffer.from(options.body)]);req.method=options.method;req.headers={authorization:options.headers.Authorization};
  let status=200,reply;
  const response={setHeader(){},set statusCode(value){status=value;},end(body){reply=JSON.parse(body);}};
  a.equal(await handle(url.slice(1),req,response),true);
  return {ok:status===200,json:async()=>reply};
 }
 function view(lose=false,uid='u'){
  const {context:c}=backend.page(),read=c.fbGet,reads=[];
  require('./helpers/transition-identity.cjs')(c);
  if(uid==='v'){c.fbAuth.currentUser={uid};c.currentUserUid=uid;c.currentUser='Segundo ficticio';c.SVServiceAuth.headers=async h=>({...h,Authorization:'Bearer fixture-second'});}
  const ref=(_,path)=>({path,toString:()=>'https://fixture.invalid/'+path});
  Object.assign(c,{fbRef:ref,fbGet:r=>{reads.push(r.path);return read(ref(null,r.path));},structuredClone,realFetch,
   fixtureLive:[],__moduleAudit:{writes:[]},snapshot:value=>({val:()=>structuredClone(value)}),
   FB_PATHS:{ventas:'sisventas/ventas',presupuestos:'sisventas/presupuestos'},
   pptoData:[{...base,fbKey:'demo'}],document:{addEventListener(){}},currentUserEmail:''});
  c.document.getElementById=()=>null;c.addEventListener=()=>{};c.SVClientAccountHost=require('../js/modules/client-account-host.v1').install(c);
  const budget=vm.runInContext(Port.script(),c);
  const deny=()=>{throw Error('Unexpected direct SDK write');};
  const sdk={ref,get:c.fbGet,update:deny,set:deny,remove:deny,push:deny,
   async runTransaction(r,transform){
    if(r.path!==counter)return budget(r,transform);
    const actual=backend.get(counter),next=transform(actual);
    a.ok(Number.isSafeInteger(next)&&next>actual);
    apply(backend.state,{[counter]:next});return {committed:true,snapshot:c.snapshot(next)};
   }};
  c.SVLaborWrites=require('../js/core/labor-writes').create(c);
  c.SVLaborWrites.install({sdk});
  for(const file of ['core/guarded-writes','core/commercial-ownership','modules/commercial-document-controls']){
   vm.runInContext(fs.readFileSync('js/'+file+'.js','utf8'),c);
  }
  c.SVSaleCosts=require('../js/core/sale-costs.v1').create(c);
  c.SVBudgetConversionCosts=require('../js/core/budget-conversion-costs.v1')(c);
  c.SVSaleWriter=require('../js/core/sale-writer.v1').create(c);
  for(const name of ['pptoPersistirGuardar','_maxNumeroVentaLocal','_resultadoConversionPresupuestoExistente','_svCargaOperacion__convertirPresupuestoEnVentaAtomico','_convertirPresupuestoEnVentaAtomico'])vm.runInContext(functionSource(name),c);
  c.SVCommercialOwnership.contextChanged();c.pptoData=[{...base,fbKey:'demo'}];
  const send=c.fetch;
  c.fetch=async(...args)=>{const result=await send(...args);if(lose&&result.ok&&args[0].endsWith('/laboral/escritura')&&Port.isConversion(JSON.parse(args[1].body))){lose=false;throw Error('Lost ACK');}return result;};
  const sale=require('../js/core/sale-economics-model.v1').calculate({conIva:false,items:[{cod:'P',qty:1,punit:100,costoUnitarioCompra:25}]});
  return {budget,reads,c,edit:(old,obs,changes={})=>c.pptoPersistirGuardar({...old,...changes,obs,fbKey:'demo'},old),approve:()=>c.fbSet(c.fbRef(c.fbDB,path),structuredClone(base)),convert:(document=base)=>c._convertirPresupuestoEnVentaAtomico({...document,fbKey:'demo'},{...sale,...(document.items?require('../js/core/sale-economics-model.v1').calculate({conIva:false,items:document.items}):{}),fecha:base.fecha,cliente:base.cliente,clienteFbKey:'c',responsableUid:'u'},{fecha:base.fecha,usuario:'u',accion:'Cliente considerado visto y aceptado al convertir a venta'})};
 }
 return {backend,view,writes};
}
const target='sisventas/ventas/ppto_demo';
const terms=(punit,qty=1)=>({total:punit*qty,subtotal:punit*qty,items:[{cod:'P',qty,punit,costoUnitarioCompra:25}]});
for(const phase of ['before','during'])for(const [change,expected] of [
 ['price',terms(200)],['quantity',terms(100,3)],['audit-only',terms(100)]
])test('changed '+change+' '+phase+' conversion: conflict, fresh conversion, single sale',async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),first=view(),second=view(false,'v');
 await first.edit(b.get(path),'original',terms(100));
 const original=b.get(path);
 let edited;
 async function update(){
  b.setHook(null);
  const old=b.get(path);
  if(phase==='during')a.ok(old.conversionEnCurso?.token);
  edited=await second.edit(old,'reviewed',{...expected,audit:[...old.audit,{accion:'Edición',uid:'v'}]});
 }
 if(phase==='before')await update();
 else b.setHook(cmd=>Port.isConversion(cmd)?update():undefined);
 await a.rejects(first.convert(original),{code:'SV_CONFLICT'});
 const record=b.get(path);
 a.equal(edited.fbKey,'demo');
 a.equal(Object.hasOwn(record,'fbKey'),false);
 a.equal(Object.hasOwn(record,'conversionEnCurso'),false);
 const {fbKey,conversionEnCurso,...raw}=edited;
 a.deepEqual(record,raw);
 a.equal(record.total,expected.total);
 a.deepEqual(record.items,expected.items);
 a.deepEqual(record.audit,[...original.audit,{accion:'Edición',uid:'v'}]);
 a.equal(b.get(target),null);
 if(phase==='before')a.equal(b.get(counter),9);
 const retry=await view().convert(record),sale=b.get(target);
 a.equal(retry.reutilizada,false);
 a.equal(sale.presupuestoFbKey,fbKey);
 a.equal(b.get(path).ventaFbKey,'ppto_demo');
 a.equal(sale.total,expected.total);
 const [row]=Object.values(sale.items);
 a.deepEqual([row.qty,row.punit,row.costoUnitarioCompra],[expected.items[0].qty,expected.items[0].punit,25]);
 a.deepEqual(b.get(path).audit.slice(0,record.audit.length),record.audit);
 a.equal(b.get(path).audit.length,record.audit.length+2);
 const after=structuredClone(b.state);
 a.equal((await view().convert(record)).reutilizada,true);
 a.deepEqual(b.state,after);
 a.equal(b.commits.filter(p=>Object.hasOwn(p,target)).length,1);
});
test('lost ACK, subsequent partial payment and audit survive replay from another view',async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),first=view(true);
 await first.edit(b.get(path),'original',terms(100));
 await a.rejects(first.convert(b.get(path)),/Lost ACK/);
 const sale=b.get(target);
 a.equal(sale.total,100);
 const payment={ventaFbKey:'ppto_demo',ventaId:sale.id,cliente:sale.cliente,medio:'Transferencia',ts:1796083200000,monto:25,fecha:base.fecha,usuarioUid:'v'};
 apply(b.state,{'sisventas/pagos/p1':payment,[target+'/totalPagado']:25,[target+'/estadoPago']:'seniado',[target+'/audit']:[...(sale.audit||[]),{accion:'Pago parcial',uid:'v'}]});
 const before=structuredClone(b.state),count=b.commits.length,commands=b.commands.length;
 const retry=await view(false,'v').convert(b.get(path));
 a.equal(retry.reutilizada,true);a.equal(retry.venta.id,sale.id);a.equal(retry.venta.conversionId,sale.conversionId);
 a.deepEqual(b.get('sisventas/pagos/p1'),payment);a.equal(retry.venta.totalPagado,25);a.deepEqual(retry.venta.audit,b.get(target).audit);a.deepEqual(b.state,before);a.equal(b.commits.length,count);a.equal(b.commands.length,commands);
});
test('conversion consumes the initial SDK snapshot only for the reviewed record',async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),v=view();
 await v.edit(b.get(path),'original',terms(100));
 const prepare=v.c.SVCommercialOwnership.prepare;
 let atPrepare;
 v.c.SVCommercialOwnership.prepare=async(...args)=>{
  const result=await prepare(...args);atPrepare=v.reads.filter(x=>x===path).length;return result;
 };
 v.reads.length=0;
 await v.convert(b.get(path));
 a.equal(atPrepare,1);
 a.equal(v.reads.filter(x=>x===path).length,4);
 a.equal(b.get(path).ventaFbKey,'ppto_demo');
 a.equal(b.get(target).total,100);
});
for(const change of ['base','role'])test('conversion invalidates snapshot on '+change+' change',async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),v=view();
 const before=b.get(path),prepare=v.c.SVCommercialOwnership.prepare;
 v.c.SVCommercialOwnership.prepare=async(...args)=>{
  const result=await prepare(...args);
  if(change==='base')v.c.fbDB={};else v.c.currentRole='other';
  return result;
 };
 await a.rejects(v.convert(before),/sesión cambió/);
 a.deepEqual(b.get(path),before);a.equal(b.get(target),null);
});

for(const phase of ['lock','counter'])for(const change of ['role','base','auth','revision','epoch'])test('retiro '+change+' al confirmar '+phase+' no crea ni desvincula venta',async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),v=view(),c=v.c;
 const tx=c.fbRunTransaction;let changed=false;
 c.fbRunTransaction=async(ref,...args)=>{
  const result=await tx(ref,...args);
  if(!changed&&ref.path.endsWith(phase==='lock'?'/conversionEnCurso':'/contadores/venta')){
   changed=true;
   if(change==='role')c.currentRole='otro';
   if(change==='base')c.fbDB={};
   if(change==='auth')c.fbAuth.currentUser={...c.fbAuth.currentUser};
   if(change==='revision')c.PERMISOS_ROLES={[c.currentRole]:{indiceRevision:999}};
   if(change==='epoch')c._svOperacionesSesionEpoch=999;
  }
  return result;
 };
 await a.rejects(v.convert(b.get(path)),/sesión cambió/);
 a.equal(changed,true);a.equal(b.get(target),null);a.equal(b.get(path).ventaFbKey,undefined);
});

for(const record of [path,target])test('retorno conserva una edición posterior a la lectura inicial de '+record,async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),v=view();
 await v.edit(b.get(path),'original',terms(100));
 await v.convert(b.get(path));
 const sale=b.get(target),original=b.get(path),{digest}=require('../cotizador/labor-guard');
 const budget=require('../js/core/sale-budget-transition.v1').reopenOriginal(sale,original,'ppto_demo','u',Date.now(),require('node:crypto').randomUUID());
 const cmd={id:'return-late-edit',kind:'atomic',purpose:'sale-return-to-budget',path:'',
  value:{[target]:null,[path]:budget},expectedHashes:{[target]:digest(sale),[path]:digest(original)}};
 const expected=structuredClone(b.state),count=b.commits.length;
 const edit={[record+'/obs']:'Cambio concurrente confirmado'};
 apply(expected,edit);
 let changed=false;
 b.store.query=async(p,k,val)=>{
  if(!changed){changed=true;apply(b.state,edit);}
  return Object.fromEntries(Object.entries(b.get(p)||{}).filter(([,row])=>row[k]===val));
 };
 await a.rejects(b.gateway.write({uid:'u',claims:{uid:'u'}},cmd),{code:'SV_SALE_RETURN_BLOCKED'});
 a.ok(changed);a.equal(b.commits.length,count);a.deepEqual(b.state,expected);
});
test('conversion and original return verify both history coverages together with independent reads',async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),v=view();
 await v.edit(b.get(path),'original',terms(100));
 const read=b.store.read.bind(b.store),active=new Set(),pairs=[];
 b.store.read=async p=>{
  active.add(p);
  if(p.startsWith('sv_client_history/v1/coverage/all/')&&active.has('sv_client_history/v1/coverage/all/ventas')&&active.has('sv_client_history/v1/coverage/all/pagos'))pairs.push(p);
  try{return await read(p);}finally{active.delete(p);}
 };
 await v.convert(b.get(path));
 const n=pairs.length;
 b.store.query=async(p,k,v)=>Object.fromEntries(Object.entries(b.get(p)||{}).filter(([,row])=>row[k]===v));
 const sale=b.get(target),original=b.get(path),{digest}=require('../cotizador/labor-guard');
 const budget=require('../js/core/sale-budget-transition.v1').reopenOriginal(sale,original,'ppto_demo','u',Date.now(),require('node:crypto').randomUUID());
 const cmd={id:'return-paired-demo',kind:'atomic',purpose:'sale-return-to-budget',path:'',value:{[target]:null,[path]:budget},expectedHashes:{[target]:digest(sale),[path]:digest(original)}};
 await b.gateway.write({uid:'u',claims:{uid:'u'}},cmd);
 a.equal(b.get(target),null);a.equal(b.get(path).total,100);
 a.ok(n>0);a.ok(pairs.length>n);
});
test('inconsistent financial history coverage prevents returning a sale and preserves all original records',async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),v=view();
 await v.edit(b.get(path),'original',terms(100));
 await v.convert(b.get(path));
 b.store.query=async(p,k,v)=>Object.fromEntries(Object.entries(b.get(p)||{}).filter(([,row])=>row[k]===v));
 const sale=b.get(target),original=b.get(path),{digest}=require('../cotizador/labor-guard');
 const budget=require('../js/core/sale-budget-transition.v1').reopenOriginal(sale,original,'ppto_demo','u',Date.now(),require('node:crypto').randomUUID());
 const cmd={id:'return-paired-stale',kind:'atomic',purpose:'sale-return-to-budget',path:'',value:{[target]:null,[path]:budget},expectedHashes:{[target]:digest(sale),[path]:digest(original)}};
 const read=b.store.read.bind(b.store),before=structuredClone(b.state),count=b.commits.length;
 b.store.read=async p=>p==='sv_client_history/v1/coverage/all/pagos'?{originalRecords:999}:read(p);
 await a.rejects(b.gateway.write({uid:'u',claims:{uid:'u'}},cmd),{code:'SV_CLIENT_HISTORY_INCOMPLETE'});
 a.equal(b.commits.length,count);a.deepEqual(b.state,before);
});
for(const uid of ['u','v'])test('conversión aceptada mantiene trazas, cobertura y correlativo · '+uid,async()=>{
 const {backend:b,view}=await fixture(true,true,false,true,{...base,estado:'aceptado'});
 await view().edit(b.get(path),'original',terms(100));
 const reviewed=b.get(path),previous=b.get(counter);
 a.equal(reviewed.estado,'aceptado');a.equal(previous,9);
 let commits=0;
 b.setRejectPatch(patch=>{
  if(!Object.hasOwn(patch,target))return;
  commits++;
  const guard=b.get('sv_labor_guard'),receipt=patch['sv_labor_receipts/'+guard.opId];
  a.equal(guard.actorUid,uid);a.equal(receipt.actorUid,uid);
  a.equal(receipt.fence,guard.fence);a.equal(receipt.digest,guard.digest);
  a.equal(patch.sv_labor_guard,null);
  a.ok(!b.get(target));a.equal(b.get(counter),previous+1);
  a.equal(Object.hasOwn(patch,counter),false);
  const sale=patch[target];
  a.equal(sale.id,'#V-000010');a.equal(sale.convertidaPorUid,uid);
  a.equal(sale.total,reviewed.total);a.equal(sale.presupuestoFbKey,'demo');
  a.ok(sale.audit.length);a.equal(patch[path+'/estado'],'convertido');
  a.equal(patch[path+'/ventaFbKey'],'ppto_demo');
  a.equal(patch[path+'/ventaId'],sale.id);
  a.deepEqual(patch[path+'/audit'].slice(0,reviewed.audit.length),reviewed.audit);
  const keys=Object.keys(patch);
  for(const group of ['sv_commercial_pages/v1/budgetSales','sv_commercial_pages/v1/collectionTotals',
   'sv_client_accounts/v1/dependents','sv_client_accounts/v1/coverage','sv_client_history/v1/coverage'])
   a.ok(keys.some(k=>k===group||k.startsWith(group+'/')),group);
 });
 await view(false,uid).convert(reviewed);
 a.equal(commits,1);
 const before=structuredClone(b.state);
 a.equal((await view(false,uid==='u'?'v':'u').convert(b.get(path))).reutilizada,true);
 a.deepEqual(b.state,before);a.equal(commits,1);
});

for (const mode of ['off','on','lost','broken']) test('Traza de conversión sin datos · '+mode,async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),v=view(mode==='lost'),lines=[];
 await v.edit(b.get(path),'original',terms(100));
 if(mode!=='off')v.c.SVTracePhases=true;
 v.c.console={info(...args){lines.push(args);if(mode==='broken')throw Error('diagnóstico no disponible');}};
 const convert=v.convert(b.get(path));
 if(mode==='lost')await a.rejects(convert,/Lost ACK/);else await convert;
 a.equal(b.get(target).total,100);a.equal(b.get(counter),10);
 if(mode==='off'){a.deepEqual(lines,[]);return;}
 const phases=['preparacion','bloqueo','relectura','contador','escritura',mode==='lost'?'liberacion':'verificacion'];
 a.deepEqual(lines.map(line=>line[1]),phases);
 for(const [i,line] of lines.entries()){
   a.equal(line.length,4);a.equal(line[0],'[V4 conversión]');
   a.equal(line[2],mode==='lost'&&i===4?'error':'respuesta');
   a.ok(Number.isFinite(line[3])&&line[3]>=0);
 }
});

test('Cuentas coordinadas: compare del bloqueo, contador SDK, atomic y lectura conjunta',async()=>{
 const {backend:b,view}=await fixture(true,true,false,true),v=view();
 await v.edit(b.get(path),'original',terms(100));
 const before=b.commands.length,timeline=[];
 const transaction=v.c.fbRunTransaction,send=v.c.fetch,read=v.c.fbGet;
 v.c.fbRunTransaction=(ref,...args)=>{
   if(ref.path===counter)timeline.push('contador');
   return transaction(ref,...args);
 };
 v.c.fetch=(url,opts)=>{
   if(url.endsWith('/laboral/escritura')){
     const body=JSON.parse(opts.body);
     timeline.push(Port.isConversion(body)?'atomic':body.kind);
   }
   return send(url,opts);
 };
 v.c.fbGet=(ref,...args)=>{
   if(timeline.includes('atomic') && (ref.path===path || ref.path===target))
     timeline.push(ref.path===path?'presupuesto':'venta');
   return read(ref,...args);
 };
 await v.convert(b.get(path));
 a.deepEqual(b.commands.slice(before).map(x=>x.kind),['compare','atomic']);
 a.equal(b.commands[before].path,path+'/conversionEnCurso');
 a.deepEqual(timeline.slice(0,3),['compare','contador','atomic']);
 a.deepEqual([...new Set(timeline.slice(3))].sort(),['presupuesto','venta']);
 const retry=view(),lines=[];retry.c.SVTracePhases=true;retry.c.console={info:(...args)=>lines.push(args)};
 const reused=await retry.convert(b.get(path));
 a.equal(reused.reutilizada,true);a.equal(b.commands.length,before+2);a.equal(b.get(counter),10);
 a.deepEqual(lines.map(x=>x[1]),['preparacion','venta-existente']);
});
