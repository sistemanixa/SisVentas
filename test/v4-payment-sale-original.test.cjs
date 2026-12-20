'use strict';
// UI y consultas comerciales genuinas. Transporte local en RAM, navegación y DOM de prueba.
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const Pages=require('../cotizador/commercial-pages-projections');
const Reader=require('../js/core/commercial-pages-reader.v1');
const {createCommercialOwnership}=require('../cotizador/commercial-ownership');
const {create}=require('../cotizador/commercial-sale-payments');
const read=file=>fs.readFileSync(require.resolve(file),'utf8').replace(/\r\n/g,'\n');
const prefix=read('./sale-payment-history-rebuild-ui.test.cjs').split("test('Cobro confirmado con historial pendiente")[0];
const {lab,indicators}=vm.compileFunction(prefix+'\nreturn {lab,indicators};',['require'])(require);
const account=read('./client-account-context-actions.test.cjs').split("for(const action of")[0];
const accountFixture=vm.compileFunction(account+'\nreturn fixture;',['require'])(require);
const collections=read('../js/modules/collections-indexed-host.v1');
const sales=read('../js/modules/sales-indexed-host.v1');
async function setup(){
 const x=lab(),f=x.f;
 const sale=f.tree.sisventas.ventas.s;
 Object.assign(sale,{fecha:'2026-12-01',responsableUid:'u',clienteFbKey:'c',cliente:'Persona ficticia'});
 f.tree.sisventas.pagos.initial.fecha='2026-12-01';
 f.tree.sv_permisos={admin:{indiceRevision:1,indiceVersion:2,indiceModulos:{venta:true,detalle:true,cobranzas:true,cuentacorriente:true}}};
 const cfg={ready:true,schema:1,generation:'sale-original',nativeCollectionsReady:true,nativeCollectionsSchema:1};
 apply(f.tree,{...(await Pages.prepare({sales:{s:sale},payments:f.tree.sisventas.pagos,owner:()=> 'u',generation:cfg.generation,nativeCollections:true})).patch,sv_commercial_pages_config:cfg});
 const p=x.page(),c=p.c,server=[],sdk=[],storeReads=[];
 const db={ref:path=>({get:async()=>{storeReads.push(path);return {val:()=>f.get(path)};}})};
 const own=createCommercialOwnership({db,enabled:true,scopedReads:true,auth:{verifyIdToken:async()=>({uid:'u'})},
  readAsUser:(path,actor)=>f.store.readAsUser(path,actor),queryReader:async()=>{storeReads.push('sv_usuarios');return {person:{uid:'u',rol:'admin',activo:true,nombre:'Persona ficticia'}};}});
 const api=create({ownership:own,store:f.store});
 delete c.SVSalePaymentHistorySDK;
 c.SISVENTAS_FUNCTIONS={cotizadorProveedor:'https://fixture.invalid',saleOriginalSDK:true};
 c.fbAuth.currentUser.getIdToken=async()=>'fixture';
 c.fetch=async(url,opts)=>{
  const path=new URL(url);a.equal(opts.method,'GET');a.equal(path.pathname,'/comerciales/ventas/registro/s');
  server.push(path.search||'registro');
  const req={url,method:'GET',headers:{authorization:opts.headers.Authorization}},actor=await own.authorize(req,'ventas');
  if(!path.search)return Response.json({ok:true,record:{...(await own.visibleRecordsByIds(actor,'ventas',['s'])).s,fbKey:'s'}});
  a.equal(path.search,'?para=pagos');
  const record=(await own.readAuthorizedRecordsByIds(actor,'ventas',['s'])).s;
  const data=await api.load({req,actor,saleKey:'s',record});
  return Response.json({ok:true,...data,record:{...data.record,fbKey:'s'}});
 };
 c.ventasList=[];c.fbGet=async path=>{sdk.push(path);return {val:()=>f.get(path)};};
 c.SVCommercialPagesReader=Reader;
 const element=()=>({setAttribute(){},append(){}});
 c.document.createElement=element;c.document.createTextNode=String;
 Object.assign(p.node('venta-detalle-view'),{replaceChildren(){},append(){}});
 c.root=c;c.svPuedeLeerDominio=()=>true;
 c.verDetalleVenta=()=>c.renderDetalleVenta(c.ventasList[0]);
 const start=sales.indexOf('async function hydrate(');
 vm.runInContext(sales.slice(sales.indexOf('let preview='),sales.indexOf('\n'))+'\n'+sales.slice(start,sales.indexOf('const actions=',start)),c);
 return {p,c,f,sdk,server,storeReads};
}
async function run(route,direct=true,change){
 const {p,c,f,server,sdk,storeReads}=await setup();
 const h=accountFixture('openSale'),root=h.root;
 Object.assign(root,{fbAuth:c.fbAuth,fbDB:c.fbDB,fbRef:c.fbRef,fbGet:c.fbGet,SVCommercialOwnership:c.SVCommercialOwnership,
  SISVENTAS_FUNCTIONS:c.SISVENTAS_FUNCTIONS,SVCommercialPagesReader:Reader,document:h.context.doc,svPuedeLeerDominio:()=>true,
  _svOperacionesSesionEpoch:1,ventasList:c.ventasList,location:{hash:'#/'+route}});
 root.SISVENTAS_FUNCTIONS.saleOriginalSDK=direct;
 let opening,rendered;
 const open=id=>{opening=c.openSale(id);return opening;};
 root.irAVentaDesdeCobranza=open;root.svNavegarDirecto=(_,fn)=>fn();root.verDetalleVenta=open;
 const original=c.renderDetalleVenta;
 c.renderDetalleVenta=(...args)=>{const result=original(...args);if(p.html().includes('Saldo pendiente: $180'))rendered=performance.now();return result;};
 const row=f.get('sv_commercial_pages/v1/records/payments/initial');
 a.equal(row.saleKey,'s');
 change?.(root,row);
 let click=h.run;
 if(route==='cobranzas'){
  const env={root,document:root.document,active:()=>true,actions:new Map(),annulling:new Map(),enabled:true,state:{rows:[row]}};
  const lines=collections.split('\n').filter(s=>/^const (route|allowed|capture|authorized|sameActor|same)=/.test(s));
  vm.runInNewContext(lines.join('\n')+'\nlet '+collections.match(/reader=enabled\?[\s\S]*?\):null;/)[0]+'\n'+
   collections.slice(collections.indexOf('async function action('),collections.indexOf('function retire(')),env);
  click=()=>env.action('sale',row.key,{setAttribute(){}});
 }
 f.reads.length=0;
 const start=performance.now();await click();await opening;
 if(change)return {h,server,sdk,opening};
 a.ok(rendered,JSON.stringify([h.seen,p.messages,server,sdk]));
 a.match(indicators(p),/\$180,00/);a.equal(c._ventaDetalleActual.fbKey,'s');
 a.equal(c._svVentaPaymentHistoryReader.state(c._ventaDetalleActual).paidAmount,20);
 a.equal(f.commits.length,0);
 return {route,direct,ms:rendered-start,server,sdk,backend:storeReads.length+f.reads.length};
}

async function measure(){
 const results=[];
 for(const route of ['cuentacorriente','cobranzas']){
  await run(route);
  const samples=[];
  for(let i=0;i<5;i++)samples.push(await run(route));
  const {ms,...meta}=samples[0];
  const times=samples.map(s=>Number(s.ms.toFixed(3)));
  results.push({...meta,samples:times,median:[...times].sort((a,b)=>a-b)[2]});
 }
 console.log(JSON.stringify(results,null,2));
}
if(process.env.SV_MEASURE_ORIGINAL==='1')test('Medición puntual',measure);
else {
for(const route of ['cuentacorriente','cobranzas']){
 test(route+' · Ver venta por SDK conserva el saldo comercial y evita el primer GET',async()=>{
  const normal=await run(route,false),direct=await run(route);
  a.deepEqual(normal.server,['registro','?para=pagos']);
  a.deepEqual(direct.server,['?para=pagos']);
  // Resolver la referencia y mostrar la ficha consume un solo corte de cobertura.
  const stages=route==='cuentacorriente'?1:2;
  a.equal(direct.sdk.filter(p=>p==='sv_commercial_pages_config').length,stages);
  a.equal(direct.sdk.filter(p=>p==='sv_commercial_pages/v1/coverage').length,stages*2);
  a.equal(direct.sdk.length,route==='cuentacorriente'?6:10);
  a.equal(direct.sdk.filter(path=>path==='sisventas/ventas/s').length,1);
  a.deepEqual(direct.sdk.filter(path=>path!=='sisventas/ventas/s'),normal.sdk);
  a.ok(direct.backend+1<normal.backend);
 });
}
test('Cuenta · revisión de permisos perdida durante la lectura descarta el original',async()=>{
 const {h,server,sdk,opening}=await run('cuentacorriente',true,root=>{
  const get=root.fbGet;
  root.fbGet=async path=>{const snapshot=await get(path);root.PERMISOS_ROLES.admin.indiceRevision++;return snapshot;};
 });
 a.equal(opening,undefined);a.deepEqual(h.root.ventasList,[]);
 a.deepEqual(server,[]);a.deepEqual(sdk,['sisventas/ventas/s']);
});
test('Cobranzas · rechazo SDK sin rescate por servicio',async()=>{
 const {h,server,opening}=await run('cobranzas',true,root=>{
  const get=root.fbGet;
  root.fbGet=path=>path==='sisventas/ventas/s'?Promise.reject(Error('Acceso denegado')):get(path);
 });
 a.equal(opening,undefined);a.deepEqual(h.root.ventasList,[]);
 a.deepEqual(h.seen,['Acceso denegado']);a.deepEqual(server,[]);
});
test('Cobranzas · ownerUid inferido no habilita a leer el original directamente',async()=>{
 const calls=[];
 const {sdk,opening}=await run('cobranzas',true,root=>{
  root.currentRole='administrativo';root.PERMISOS_ROLES.administrativo={indiceRevision:1};
  root.SVCommercialOwnership={request:async(...args)=>{calls.push(args);throw Error('Sin acceso');}};
 });
 a.equal(opening,undefined);a.deepEqual(calls,[['ventas','registro/s']]);
 a.ok(!sdk.includes('sisventas/ventas/s'));
});
}
