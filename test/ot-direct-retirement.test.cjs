'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.SV_STOCK_SOURCE_ROOT||path.resolve(__dirname,'..');
const Lifecycle=require('../js/modules/ot-lifecycle.js');
const Host=require('../js/core/ot-direct-host.v1.js');
const FirebaseRead=require('../js/core/ot-firebase-read.v1.js');
const Session=require('../js/core/stock-clean-ot-session.v1.js');
const Money=require(path.join(root,'js/core/commercial-money.v1.js'));
const Record=require(path.join(root,'js/core/record-list-model.js'));
const source='sisventas/ordenes_trabajo/ot',summary='sisventas/listados_resumen/ordenes_trabajo/ot',stock='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
function fixture(){
 const ot={fbKey:'ot',id:'OT-FICTICIA',eliminado:true,estado:'con_observaciones',firmaClienteUrl:'firma-ficticia',fechaCierre:'original',stockFlowRevision:1,materiales:[{productoKey:'p',cod:'P-FIC',vendida:3,entregada:3,instalada:1,devueltaPendiente:2,devuelta:0,custodiaActiva:true,costoUnitario:37}],audit:[]};
 const inv={general:5,stockFlowRevision:2,_svReadRevision:3};
 const state=new Map([[source,structuredClone(ot)],[summary,Record.summary('ordenes_trabajo',ot)],[stock,structuredClone(inv)],[mirror,structuredClone(inv)],['sisventas/productos/p',{unidad:'Unidad'}],['sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'}]]);
 const writes=[],notes=[],reads=[];const pending=new Map();let loseAck=false,nextId=0;
 const readFresh=async key=>{
  if(state.has(key))return structuredClone(state.get(key));
  const parent=[...state.keys()].find(prefix=>key.startsWith(prefix+'/'));
  return structuredClone(parent?key.slice(parent.length+1).split('/').reduce((value,part)=>value?.[part],state.get(parent))??null:null);
 };
 function update(patch){writes.push(structuredClone(patch));for(const [key,value]of Object.entries(patch)){const base=[...state.keys()].find(prefix=>key.startsWith(prefix+'/'));assert.ok(base,key);const parts=key.slice(base.length+1).split('/'),leaf=parts.pop();const target=parts.reduce((row,p)=>row[p]??={},state.get(base));target[leaf]=structuredClone(value);}if(loseAck){loseAck=false;throw Error("Acuse perdido");}}
 function mount(record,{start=true,transport=false}={}){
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
 const win={otData:[record],otActualId:record.fbKey,currentUser:'Ficticio',currentUserUid:'uid',currentRole:'admin',fbAuth:{currentUser:user},fbDB:{},_svOperacionesSesionEpoch:7,PERMISOS_ROLES:{admin:{indiceRevision:1}},location:{hash:'#ordentrabajo',hostname:'127.0.0.1'},tienePermiso:key=>key==='ot.entregarMateriales',prodData:{},svConfirm:async()=>true,notify:v=>notes.push(v),SVCommercialMoney:Money,SVStockCleanOTSession:Session,SVOTFirebaseRead:FirebaseRead,fbApp:{options:{databaseURL:'https://fixture.invalid/'}},sessionStorage:{getItem:key=>pending.get(key)??null,setItem:(key,value)=>pending.set(key,value),removeItem:key=>pending.delete(key)},fbRef:(_db,key)=>key,fbUpdate:(ref,patch)=>{assert.equal(ref,undefined);return update(patch);},crypto:{randomUUID:()=> 'return-'+(++nextId)},fetch:transport?fetch:()=>assert.fail('No HTTP'),fbGuardarOT:()=>assert.fail('No segundo guardado OT')};win.fbDB.app=win.fbApp;win.SVOTLifecycle=Lifecycle.create(win);if(start)win.SVOTLifecycle.startDirectTest({enabled:true,fetch});const context={window:win,document:{getElementById:()=>null,body:{},documentElement:{}},requestAnimationFrame(){}};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(root,'js/modules/ot-material-custody.js'),'utf8'),context);return win;}
 function another(sku){
  const other={...structuredClone(ot),fbKey:'other',id:'OT-OTRA'};
  other.materiales[0].productoKey=sku;
  state.set('sisventas/ordenes_trabajo/other',structuredClone(other));
  state.set('sisventas/listados_resumen/ordenes_trabajo/other',Record.summary('ordenes_trabajo',other));
  if(sku!=='p'){
   state.set('sisventas/inventario_operativo/'+sku,structuredClone(inv));
   state.set('sisventas/compras_resumen/inventario_operativo/'+sku,structuredClone(inv));
   state.set('sisventas/productos/'+sku,{unidad:'Unidad'});
  }
  return other;
 }
 return {state,writes,notes,reads,mount,pending,another,initial:structuredClone(ot),loseNextAck:()=>{loseAck=true;}};

}

async function loseReceipt(f){
 f.loseNextAck();
 await f.mount(f.initial).otCustodiaConfirmarRecepcion();
 assert.equal(f.writes.length,1,JSON.stringify(f.notes));
 assert.equal(f.pending.size,1);
 assert.equal(f.state.get(stock).general,7);
 assert.equal(f.state.get(summary).materiales[0].devuelta,2);
 assert.equal(f.state.get(mirror).general,7);
}
test('retirar invalida un handle, mantiene close en servicio y bloquea escrituras físicas sin reinstalar',async()=>{
 const f=fixture();
 const win=f.mount(f.initial), lifecycle=win.SVOTLifecycle;
 const handle=await lifecycle.prepare(f.initial,{kind:'return'});
 lifecycle.uninstallDirect();
 lifecycle.uninstallDirect();
 assert.equal(lifecycle.route('close'),'service');
 await assert.rejects(lifecycle.save(f.initial,{}, {kind:'return',prepared:handle}),{code:'SV_OT_DIRECT_RETIRED'});
 assert.equal(f.writes.length,0);
});
test('el retiro durante el acuse conserva la intención y permite resolver tras reinstalar',async()=>{
 const f=fixture(),win=f.mount(f.initial),lifecycle=win.SVOTLifecycle;
 const write=win.fbUpdate;
 win.fbUpdate=(...args)=>{write(...args);lifecycle.uninstallDirect();};
 await win.otCustodiaConfirmarRecepcion();
 assert.equal(f.state.get(stock).general,7);
 assert.equal(f.writes.length,1);
 assert.equal(f.pending.size,1);
 assert.equal(lifecycle.snapshotStatus(f.state.get(source)),null);
 const recovered=await f.mount(f.initial).SVOTLifecycle.resolve(f.initial);
 assert.equal(recovered.status,'committed');
 assert.equal(recovered.ot.materiales[0].devuelta,2);
 assert.equal(f.writes.length,1);
});
test('el instalador revalida cancelación después de confirmar el corte',async()=>{
 const f=fixture(),win=f.mount(f.initial,{start:false});
 win.fbAuth.app=win.fbApp;
 const abort=new AbortController();
 let finish,entered;
 const waiting=new Promise(resolve=>{entered=resolve;});
 const startup=Host.install(win,{signal:abort.signal,confirmCut:port=>{
  assert.equal(typeof port.readFresh,'function');
  return new Promise(resolve=>{finish=resolve;entered();});
 }});
 await waiting;
 abort.abort();
 finish(true);
 await assert.rejects(startup,{name:'AbortError'});
 assert.equal(win.SVOTLifecycle.route('return'),'service');
 await assert.rejects(Host.install(win,{confirmCut:async()=>false}),{code:'SV_OT_DIRECT_HOST'});
 assert.deepEqual([f.reads.length,f.writes.length],[0,0]);
});
test('el mismo puerto confirma el corte una vez y bloquea cambios posteriores',async()=>{
 const f=fixture(),win=f.mount(f.initial,{start:false,transport:true});
 win.fbAuth.app=win.fbApp;
 const marker='sisventas/config/stockFlow';
 let confirmations=0;
 await Host.install(win,{expectedCutId:'cut',confirmCut:async port=>{
  confirmations++;
  assert.deepEqual(await port.readFresh(marker),{schema:1,ready:true,cutId:'cut'});
  return true;
 }});
 assert.equal(confirmations,1);
 for(const value of [{schema:1,ready:true,cutId:'new-cut'},{schema:1,ready:false,cutId:'cut'},{schema:2,ready:true,cutId:'cut'},null]){
  f.state.set(marker,value);
  await assert.rejects(win.SVOTLifecycle.prepare(f.initial,{kind:'return'}),{code:'SV_OT_DIRECT_CUT'});
 }
 assert.equal(confirmations,1);
 assert.equal(f.writes.length,0);
});
test('otro movimiento del mismo SKU reemplaza el puntero y conserva unknown sin reenviar',async()=>{
 const f=fixture();
 await loseReceipt(f);
 await f.mount(f.another('p')).otCustodiaConfirmarRecepcion();
 assert.equal(f.writes.length,2,JSON.stringify(f.notes));
 assert.equal(f.state.get(stock).general,9);
 assert.equal(f.state.get(source).stockTransition.operationId,'return-1');
 assert.equal(f.state.get(stock).stockTransition.operationId,'return-2');
 const win=f.mount(f.initial);
 assert.deepEqual(await win.SVOTLifecycle.resolve(f.initial),{status:'unknown',operationId:'return-1'});
 assert.equal(win.SVOTLifecycle.snapshotStatus(f.initial),null);
 await win.otCustodiaConfirmarRecepcion();
 assert.equal(f.writes.length,2);
 assert.equal(f.pending.size,1);
 assert.deepEqual(await win.SVOTLifecycle.resolve(f.initial),{status:'unknown',operationId:'return-1'});
});
