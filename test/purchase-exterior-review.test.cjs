'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
async function fixture(){
 const C=require('../js/core/purchase-canonical-projections.v1'),G=C.graph;
 const graph=await G.prepare(Object.fromEntries(G.roots.map(k=>[k,null])),{generation:'coverage-fixture'});
 const row={estado:'preparacion',items:[{costoUnitario:37}],_svReadRevision:2};
 const data={...graph.patch,'sisventas/listas_materiales/L':row,
  'sisventas/compras_resumen/listas_materiales/L':require('../js/core/operational-read-model').summary('listas_materiales',row)};
 const app={options:{databaseURL:'https://fixture.invalid'}},user={uid:'u'},events=[];
 const w={SVExteriorCancelPreview:true,location:{hostname:'localhost'},SVExteriorCancelConfig:{databaseURL:app.options.databaseURL,cutId:'c'},
  fbDB:{app},fbApp:app,fbAuth:{app,currentUser:user},currentRole:'operator',currentUserUid:'u',permisoModulo:()=>true,
  SVPurchaseCanonicalProjections:C,SVPurchaseExteriorPorts:require('../js/core/purchase-exterior-ports.v1'),crypto:globalThis.crypto,
  SVOTFirebaseRead:{create:()=>({refreshAccess:async()=>{},readFresh:async p=>{
   assert.equal(p,'sisventas/config/stockFlow');events.push('cut');return {schema:1,ready:true,cutId:'c'};}})},
  fbRef:(_,p)=>p,fbOrderByChild:k=>k,fbEqualTo:v=>v,fbLimitToFirst:n=>n,fbQuery:(...a)=>a,
  fbGet:async ref=>{events.push(ref);return {val:()=>Array.isArray(ref)?null:data[ref]};},
  fbUpdate:()=>events.push('write'),notify:t=>events.push(t),SVGuardedWrites:{errorMessage:e=>e.message}};
 const context=vm.createContext({window:w,globalThis:w,state:{lists:[{fbKey:'L'}]},detail:()=>events.push('old')});
 vm.runInContext(read('js/core/purchase-exterior-review.v1.js'),context);
 const ui=read('js/modules/purchase-orders.js');
 vm.runInContext(ui.slice(ui.indexOf('const cancellationsInFlight='),ui.indexOf('function balanceExplicitExteriorList')),context);
 return {w,events,row,run:()=>w.ocEliminarPreparacionExterior('L')};
}
test('vista previa usa plan real, dos cortes y ninguna escritura',async()=>{
 const {events,run,row}=await fixture();await run();
 assert.match(events.at(-1),/Preparación revisada/);
 assert.equal(events.filter(x=>x==='cut').length,2);
 assert.deepEqual(events.find(Array.isArray),['sisventas/ordenes','listaMaterialesId','L',1]);
 assert.equal(row.estado,'preparacion');assert.ok(!events.includes('write')&&!events.includes('old'));
});
for(const mode of ['cut','marker','late','user','db','permission','order','stale','missing','offline']){
 test('bloquea sin descarte '+mode,async()=>{
  const {w,events,row,run}=await fixture();const get=w.fbGet;
  if(mode==='cut')w.SVExteriorCancelConfig.cutId='other';
  if(mode==='marker'){let n=0;w.SVOTFirebaseRead.create=()=>({refreshAccess:async()=>{},readFresh:async()=>({schema:1,ready:true,cutId:++n===1?'c':'changed'})});}
  if(mode==='missing')delete w.fbQuery;
  if(mode==='offline')w.navigator={onLine:false};
  w.fbGet=async ref=>{
   const snap=await get(ref);
   if(mode==='user')w.fbAuth.currentUser={uid:'u'};
   if(mode==='db')w.fbDB={app:w.fbApp};
   if(mode==='permission')w.permisoModulo=()=>false;
   if(mode==='order'&&Array.isArray(ref))return {val:()=>({OC:{listaMaterialesId:'L'}})};
   if(mode==='stale'&&events.length===3)row._svReadRevision++;
   if(mode==='late'&&Array.isArray(ref))w.SVExteriorCancelConfig.cutId='new';
   return snap;
  };
  await run();assert.ok(events.length);assert.doesNotMatch(events.at(-1),/Preparación revisada|descartada/);
  assert.ok(!events.includes('old')&&!events.includes('write'));
  if(['missing','offline','cut'].includes(mode))assert.ok(!events.some(e=>String(e).includes('listas_materiales')));
 });
}
test('orden de carga y caché',()=>{
 for(const f of ['index.html','sw.js']){
  const s=read(f),a=s.indexOf('purchase-exterior-ports.v1.js'),b=s.indexOf('purchase-exterior-review.v1.js');
  assert.ok(a>0&&b>a);
 }
});
