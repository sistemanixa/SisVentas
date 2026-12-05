'use strict';
const {describe,before,after,test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..')),H=require(path.join(root,'test/helpers/purchase-native-runtime.cjs')),Browser=require(path.join(root,'test/helpers/purchase-native-browser.cjs')),runtime=H.prerequisites();
const expected=process.env.SV_PURCHASE_RULES_SHA256;
if(!/^[a-f0-9]{64}$/.test(expected||''))runtime.missing.push('SV_PURCHASE_RULES_SHA256 requerido');
const hash=()=>crypto.createHash('sha256').update(fs.readFileSync(runtime.rulesBase)).digest('hex');
const denied=e=>/permission.?denied/i.test(String(e?.code||e?.message||''));
describe('enCompra compatibility: new approved SDK, rejected legacy delta and numerical normalization',{concurrency:false,skip:runtime.missing.length?runtime.missing.join('; '):false},()=>{
 let native;
 before(async()=>{assert.equal(hash(),expected);native=await H.openEmulator({runtime});assert.equal(hash(),expected);},{timeout:130000});
 after(async()=>{await native?.close();},{timeout:30000});
 test('approved manual SDK changes enCompra; old source+mirror delta is atomically denied',{timeout:120000},async t=>{
  const originals={productos:{product:{codigo:'P1',nombre:'Ficticio',activo:true}},proveedores:{provider:{nombre:'Ficticio',activo:true}},inventario_operativo:{product:{general:3,reservado:1,consumido:2,enCompra:0}}};
  const f=await H.create({runtime,originals,native});
  try{
   const saved=await f.commit('manual-order',{number:'OC-39991',date:'2026-12-05',providerKey:'provider',items:[{productKey:'product',quantity:4,unitCost:10}]});
   const source='sisventas/inventario_operativo/product',mirror='sisventas/compras_resumen/inventario_operativo/product';
   assert.equal(await native.get(source+'/enCompra'),4);assert.equal(await native.get(mirror+'/enCompra'),4);assert.equal(f.metrics.sdkBusinessCommits,1);
   const before=await native.get('sisventas');
   const orderKey=f.raw.require('./purchase-manual-order-plan').newKey(saved.operationId),order=await native.get('sisventas/ordenes/'+orderKey);
   await assert.rejects(f.DB.set(f.DB.ref(f.db,'sisventas/ordenes/legacy_unapproved'),{...order,numero:'OC-39992'}),denied,'old order first write must fail before its later inventory step');
   await assert.rejects(f.DB.update(f.DB.ref(f.db),{['sisventas/ordenes/'+orderKey+'/estado']:'enviada',['sisventas/compras_resumen/ordenes/'+orderKey+'/estado']:'enviada'}),denied,'old status source+mirror must fail atomically');
   await assert.rejects(f.DB.update(f.DB.ref(f.db),{[source+'/enCompra']:5,[mirror+'/enCompra']:5}),denied);
   assert.deepEqual(await native.get('sisventas'),before,'source, mirrors, orders and physical stock remain byte-equivalent');
   // A full record SET must not inherit a broader parent grant and bypass the invariant.
   const record=await native.get(source);await assert.rejects(f.DB.set(f.DB.ref(f.db,source),{...record,enCompra:5}),denied);
   // The Store's legacy user mode has a real UID even when it adds a service
   // claim. Such a token must not qualify as the reserved internal identity.
   const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app');
   const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'counter-user-service-'+crypto.randomUUID()),db=f.DB.getDatabase(app);
   f.DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:'fixture_admin',user_id:'fixture_admin',svLaborService:true}});
   try{
    await assert.rejects(f.DB.update(f.DB.ref(db),{[source+'/enCompra']:5,[mirror+'/enCompra']:5}),denied);
    await assert.rejects(f.DB.set(f.DB.ref(db,'sisventas/ordenes/legacy_service_user'),{...order,numero:'OC-39993'}),denied);
   }finally{f.DB.goOffline(db);await App.deleteApp(app);}
   assert.deepEqual(await native.get('sisventas'),before);assert.equal(hash(),expected);
  }finally{t.diagnostic(JSON.stringify(await f.close()));}
 });
 test('public OT return API normalizes absent enCompra to zero under the real user SDK grant',{timeout:120000},async t=>{
  const stock={general:0,reservado:1,consumido:0,asignaciones:{OT_fixture:{reservado:1,consumido:0,liberado:0}},rendicionesOT:{R_fixture:{venta:'OT_fixture',ot:'OT_fixture',enReserva:1,recibidas:0}}},products={product:{codigo:'P1',nombre:'Ficticio',activo:true}};
  const f=await H.create({runtime,native,originals:{productos:products,inventario_operativo:{product:stock}}});let ui;
  try{
   assert.equal(Object.hasOwn(await native.get('sisventas/inventario_operativo/product'),'enCompra'),false);
   ui=await Browser.purchaseNativeBrowser({native,issuer:f.issuer,projector:f.projector,sourceRoot:root,preview:true,holdProject:false,masters:{products}});
   await ui.page.waitForFunction(()=>SisVentasCompras.state.loaded.inventario_operativo&&SisVentasCompras.state.purchaseCommercialPending===false);
   await ui.page.evaluate(async()=>{await SisVentasCompras.receiveOTReturns({fbKey:'OT_fixture',id:'OT_fixture'},[{cantidad:1,material:{productoKey:'product',codigo:'P1',stockRegistro:'R_fixture',devuelta:0}}]);});
   const result=await native.get('sisventas/inventario_operativo/product');
   assert.equal(result.enCompra,0);assert.equal(result.general,1);assert.equal(result.reservado,0);assert.equal(result.consumido,0);assert.equal(result.asignaciones.OT_fixture.liberado,1);assert.equal(result.asignaciones.OT_fixture.reservado,0);
   assert.equal(result.rendicionesOT.R_fixture.enReserva,0);assert.equal(result.rendicionesOT.R_fixture.recibidas,1);assert.equal(result.rendicionesOT.R_fixture.ot,'OT_fixture');
   assert.equal(result.general+result.reservado+result.consumido,stock.general+stock.reservado+stock.consumido,'physical total is conserved');
   assert.equal(await native.get('sv_purchase_requests'),null);assert.equal(f.metrics.sdkBusinessCommits,0);assert.deepEqual(ui.commits,[]);assert.deepEqual(ui.unexpectedHttp,[]);assert.equal(await ui.page.evaluate(()=>httpWrites),0);
   assert.equal(hash(),expected);
   t.diagnostic('OT public API with real browser SDK; this is not an end-to-end click through an OT form.');
  }finally{await ui?.close();t.diagnostic(JSON.stringify(await f.close()));}
 });
});
