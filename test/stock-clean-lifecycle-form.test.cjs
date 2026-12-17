'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.SV_STOCK_SOURCE_ROOT||path.resolve(__dirname,'..');
const Lifecycle=require('../js/modules/ot-lifecycle.js');
const FirebaseRead=require('../js/core/ot-firebase-read.v1.js');
const Session=require('../js/core/stock-clean-ot-session.v1.js');
const Money=require(path.join(root,'js/core/commercial-money.v1.js'));
const Record=require(path.join(root,'js/core/record-list-model.js'));
const source='sisventas/ordenes_trabajo/ot',summary='sisventas/listados_resumen/ordenes_trabajo/ot',stock='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
function fixture(){
 const ot={fbKey:'ot',id:'OT-FICTICIA',eliminado:true,estado:'con_observaciones',firmaClienteUrl:'firma-ficticia',fechaCierre:'original',stockFlowRevision:1,materiales:[{productoKey:'p',cod:'P-FIC',vendida:3,entregada:3,instalada:1,devueltaPendiente:2,devuelta:0,custodiaActiva:true,costoUnitario:37}],audit:[]};
 const inv={general:5,stockFlowRevision:2,_svReadRevision:3};
 const state=new Map([[source,structuredClone(ot)],[summary,Record.summary('ordenes_trabajo',ot)],[stock,structuredClone(inv)],[mirror,structuredClone(inv)],['sisventas/productos/p',{unidad:'Unidad'}],['sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'}]]);
 const storage=new Map(),writes=[],notes=[],reads=[];let permitted=true;
 const readFresh=async key=>structuredClone(state.get(key)??null);
 function update(patch){writes.push(structuredClone(patch));for(const [key,value]of Object.entries(patch)){const base=[source,stock,mirror,summary].find(prefix=>key.startsWith(prefix+'/'));assert.ok(base,key);const parts=key.slice(base.length+1).split('/'),leaf=parts.pop();const target=parts.reduce((row,p)=>row[p]??={},state.get(base));target[leaf]=structuredClone(value);}}
 function mount(record,{start=true}={}){
 const user={uid:'uid',getIdTokenResult:async()=>({token:'fixture-token',claims:{svAccessVersion:'a'.repeat(48)}})};
 const fetch=async (input,options)=>{
  const url=new URL(input);
  assert.equal(url.origin,'https://fixture.invalid');
  assert.equal(url.searchParams.get('auth'),'fixture-token');
  assert.equal(options.method,'GET');
  assert.equal(options.cache,'no-store');
  const key=decodeURIComponent(url.pathname.slice(1,-5));
  reads.push(key);
  return Response.json(await readFresh(key));
 };
 const win={otData:[record],otActualId:'ot',currentUser:'Ficticio',currentUserUid:'uid',currentRole:'admin',fbAuth:{currentUser:user},fbDB:{},_svOperacionesSesionEpoch:7,PERMISOS_ROLES:{admin:{indiceRevision:1}},location:{hash:'#ordentrabajo',hostname:'127.0.0.1'},tienePermiso:key=>permitted&&key==='ot.entregarMateriales',prodData:{},svConfirm:async()=>true,notify:v=>notes.push(v),SVCommercialMoney:Money,SVStockCleanOTSession:Session,SVOTFirebaseRead:FirebaseRead,fbApp:{options:{databaseURL:'https://fixture.invalid/'}},sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,v)=>storage.set(key,v),removeItem:key=>storage.delete(key)},fbRef:(_db,key)=>key,fbUpdate:(ref,patch)=>{assert.equal(ref,undefined);return update(patch);},crypto:{randomUUID:()=> 'return-op'},fetch:()=>assert.fail('No HTTP'),fbGuardarOT:()=>assert.fail('No segundo guardado OT')};win.fbDB.app=win.fbApp;win.SVOTLifecycle=Lifecycle.create(win);if(start)win.SVOTLifecycle.startDirectTest({enabled:true,fetch});const context={window:win,document:{getElementById:()=>null,body:{},documentElement:{}},requestAnimationFrame(){}};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(root,'js/modules/ot-material-custody.js'),'utf8'),context);return win;}
 return {state,writes,notes,reads,mount,readFresh,initial:structuredClone(ot),revoke:()=>permitted=false};
}
test('UI real recibe devolución archivada; recrear vista desde original persistido no duplica stock',async()=>{
 const f=fixture(),win=f.mount(f.initial);await win.otCustodiaConfirmarRecepcion();
 assert.equal(f.writes.length,1,JSON.stringify(f.notes));
 for(const expected of [source,stock,mirror,'sisventas/productos/p','sisventas/config/stockFlow']) assert.ok(f.reads.includes(expected),expected);
 assert.equal(f.state.get(source).stockTransition.authority.accessVersion,'a'.repeat(48));assert.equal(f.state.get(stock).general,7);assert.equal(f.state.get(mirror).general,7);
 const persisted=await f.readFresh(source);assert.equal(persisted.eliminado,true);assert.equal(persisted.materiales[0].devuelta,2);assert.equal(persisted.materiales[0].devueltaPendiente,0);assert.equal(persisted.materiales[0].instalada,1);assert.equal(persisted.materiales[0].costoUnitario,37);assert.equal(persisted.firmaClienteUrl,'firma-ficticia');assert.equal(persisted.fechaCierre,'original');
 const reload=f.mount(persisted);await reload.otCustodiaConfirmarRecepcion();assert.equal(f.writes.length,1);assert.equal(f.state.get(stock).general,7);
 assert.equal(f.state.get(summary).materiales[0].devueltaPendiente,0);assert.equal(f.state.get(summary).materiales[0].devuelta,2);
});
test('cancelación o permiso retirado conserva original y disponible al recargar',async()=>{
 const f=fixture(),win=f.mount(f.initial);win.svConfirm=async()=>false;await win.otCustodiaConfirmarRecepcion();assert.equal(f.writes.length,0);
 f.revoke();await win.otCustodiaConfirmarRecepcion();assert.equal(f.writes.length,0);assert.deepEqual(await f.readFresh(source),f.initial);assert.equal(f.state.get(stock).general,5);
});

test('el arranque exige confirmación explícita, loopback y base ficticia',()=>{
 const f=fixture(),win=f.mount(f.initial,{start:false});
 const fetch=()=>assert.fail('No HTTP');
 assert.throws(()=>win.SVOTLifecycle.startDirectTest({fetch}),/base ficticia/);
 win.location.hostname='ventas.example';
 assert.throws(()=>win.SVOTLifecycle.startDirectTest({enabled:true,fetch}),/base ficticia/);
 win.location.hostname='localhost';
 win.fbApp.options.databaseURL='https://another.invalid/';
 assert.throws(()=>win.SVOTLifecycle.startDirectTest({enabled:true,fetch}),/base ficticia/);
 assert.deepEqual([f.reads.length,f.writes.length],[0,0]);
});
