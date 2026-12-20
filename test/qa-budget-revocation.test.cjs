'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs');
const {createProposalShare}=require('../cotizador/proposal-share-server');
function setup(){
 const src=fs.readFileSync(require.resolve('./guarded-budget-cache.test.cjs'),'utf8').replaceAll('\r\n','\n');
 const f=Function('require',src.slice(0,src.indexOf("\ntest('copia independiente"))+';return fixture();')(require);
 const c=f.c;
 c.tienePermiso=k=>['presupuestos.anular','presupuestos.eliminar'].includes(k);
 c.svConfirm=async()=>true;c.svFechaLocalISO=()=>new Date().toISOString().slice(0,10);
 c.buscarPptoPorRef=key=>f.record(key);c.navigator={onLine:true};
 c.fbUpdate=async(ref,values)=>f.foreign(ref.path.split('/').at(-1),values);
 load(c,['_svVigenciaBajaDetalle','pptoExtenderAuditoria','anularPptoDesdeTabla','pptoPersistirActualizar','pptoPersistirEliminar']);
 return f;
}
for(const scenario of ['cancelar','permiso','sesión','convertido','editado','eliminado','vigente'])test('V4-01 anular desde tabla con confirmación pendiente · '+scenario,async()=>{
 const f=setup(),{c}=f,key=(await f.independentCopy()).fbKey;
 const {ventas}=f.backend.db.root.sisventas;
 ventas.otra={total:101,pagos:{a:55},comision:4};
 const old=f.record(key);
 let expected;
 c.svConfirm=async()=>{
  if(scenario==='permiso')c.tienePermiso=()=>false;
  if(scenario==='sesión')c.currentUserUid='otro';
  if(scenario==='convertido'){
   ventas.linked={presupuestoFbKey:key,total:121,pagos:{a:20},saldo:101,comision:8};
   f.foreign(key,{estado:'convertido',ventaFbKey:'linked',audit:[...old.audit,{accion:'Convertido'}]});
  }
  if(scenario==='editado')f.foreign(key,{observaciones:'Edición concurrente'});
  if(scenario==='eliminado')f.write('sisventas/presupuestos/'+key,null);
  if(['convertido','editado','eliminado'].includes(scenario))f.stale(key,f.records[key]||null);
  expected=structuredClone(f.backend.db.root.sisventas);
  return scenario!=='cancelar';
 };
 await c.anularPptoDesdeTabla(key);await new Promise(setImmediate);
 if(scenario==='vigente'){
  const row=expected.presupuestos[key];row.estado='anulado';
  const added=f.records[key].audit.at(-1);
  assert.equal(added.accion,'Anulado');assert.equal(added.user,c.currentUser);row.audit.push(added);
 }
 assert.deepEqual(f.backend.db.root.sisventas,expected);
 assert.equal(f.calls.unexpected.length,0);
});
test('V4-01 la edición abierta no recrea un presupuesto eliminado ni modifica la venta',async()=>{
 const f=setup(),key=(await f.independentCopy()).fbKey,old=f.record(key);
 f.backend.db.root.sisventas.ventas.linked={presupuestoFbKey:key,total:121,comision:5,pagos:[{monto:21}]};
 await f.c.pptoPersistirEliminar(key,null,old);
 const after=structuredClone(f.backend.db.root.sisventas);
 await assert.rejects(f.c.pptoPersistirGuardar({...old,total:50},old));
 assert.deepEqual(f.backend.db.root.sisventas,after);
});

async function viewer(){
 const store=new Map(),requests=[],pending=[],handlers={},nodes={};
 const api=createProposalShare({
  authorize:async()=>({uid:'qa',role:'admin'}),
  readBudget:async(_,key)=>({id:'PP-FICT',clienteFbKey:key,cliente:'Cliente '+key,direccionCliente:'Ficticia',total:121,subtotal:100,iva:21,descuentoAmt:0,descuentoPct:0,items:[{cod:'P-62934',desc:'Sensor',qty:1,costoUnitarioCompra:77,proveedor:'INTERNO'}]}),
  store:{async create(k,v){store.set(k,v);return true;},async read(k){return structuredClone(store.get(k));},async revoke(k,{at}){store.get(k).revokedAt=at;return true;}}
 });
 const issue=async key=>(await api.create({},{budgetKeys:[key],exchangeRate:1500,exchangeLabel:'Vista'})).token;
 const first=await issue('uno'),second=await issue('dos');
 const on=(k,v)=>handlers[k]=v;
 const node=()=>({children:[],addEventListener:on,setAttribute(){},focus(){},append(...args){this.children.push(...args)},replaceChildren(...args){this.children=args}});
 const document={createElement:node,getElementById:id=>nodes[id]??=node(),addEventListener:on,hidden:false};
 const location={hash:'#'+first},history={replaceState(s){this.state=s},pushState(s){this.state=s}};
 const fetch=async(_,options)=>{
  const body=JSON.parse(options.body);requests.push(body.token);
  assert.equal(options.cache,'no-store');assert.equal(options.credentials,'omit');
  let data;
  try{data=await api.read(body)}catch(e){assert.equal(e.statusCode,410);data={ok:false,message:e.message}}
  assert.doesNotMatch(JSON.stringify(data),/costoUnitarioCompra|INTERNO/);
  return new Promise(resolve=>pending.push(()=>resolve({ok:data.ok,json:async()=>data})));
 };
 const flush=()=>new Promise(setImmediate);
 vm.runInNewContext(fs.readFileSync('js/modules/proposal-share-viewer.js','utf8'),{document,location,history,fetch,AbortSignal,window:{scrollTo(){},addEventListener:on}});
 const finish=async(i=0)=>{await flush();assert.ok(pending[i]);pending.splice(i,1)[0]();await flush()};
 await finish();
 const text=()=>JSON.stringify(nodes['share-content']);
 assert.match(text(),/Cliente uno/);
 return {api,first,second,location,handlers,document,finish,requests,text,flush};
}
test('V4-02 al volver a un enlace revocado se retira la propuesta antes de la lectura',async()=>{
 const f=await viewer();await f.api.revoke({},{token:f.first});
 f.handlers.popstate({state:null});
 assert.doesNotMatch(f.text(),/Cliente uno/);await f.finish();assert.match(f.text(),/Propuestas no disponibles/);
});
test('V4-02 cambiar de enlace ignora la respuesta previa y respeta revocación',async()=>{
 const f=await viewer();
 f.handlers.popstate({state:null});await f.flush();
 await f.api.revoke({},{token:f.second});f.location.hash='#'+f.second;
 f.handlers.hashchange();await f.finish(1);await f.finish();
 assert.equal(f.requests.at(-1),f.second);assert.match(f.text(),/Propuestas no disponibles/);assert.doesNotMatch(f.text(),/Cliente uno|Cliente dos/);
});
test('V4-02 volver desde caché de navegación revalida el enlace revocado',async()=>{
 const f=await viewer();f.handlers.pagehide({persisted:true});assert.doesNotMatch(f.text(),/Cliente uno/);
 await f.api.revoke({},{token:f.first});f.handlers.pageshow({persisted:true});await f.finish();
 assert.match(f.text(),/Propuestas no disponibles/);
});
test('V4-01 editar y anular conserva los identificadores de auditoría tras un retorno',async()=>{
 const f=setup(),key=(await f.independentCopy()).fbKey;
 const prior={conversion_1:{accion:'Convertido',conversionId:'anterior'},retorno_2:{accion:'Retorno',retornoId:'segundo'}};
 f.foreign(key,{audit:prior});f.stale(key,f.records[key]);
 const before=f.record(key),event={accion:'Revisado',usuario:'QA'};
 const edited=await f.c.pptoPersistirGuardar({...before,observaciones:'Nota',audit:[...Object.values(prior),event]},before);
 for(const row of [f.records[key],edited]){
  assert.deepEqual(JSON.parse(JSON.stringify(row.audit)).retorno_2,prior.retorno_2);
  assert.equal(Object.keys(row.audit).length,3);
 }
 const first=structuredClone(f.records[key].audit);
 await f.c.anularPptoDesdeTabla(key);
 const saved=f.records[key];
 for(const [k,v] of Object.entries(first))assert.deepEqual(saved.audit[k],v);
 assert.equal(Object.values(saved.audit).filter(e=>e.accion==='Anulado').length,1);
});
test('V4-02 un segundo enlace vigente reemplaza el anterior y vuelve a leer una sola vez al regresar',async()=>{
 const f=await viewer();
 f.location.hash='#'+f.second;f.handlers.popstate({state:null});f.handlers.hashchange();
 await f.finish();assert.match(f.text(),/Cliente dos/);assert.doesNotMatch(f.text(),/Cliente uno/);
 f.document.hidden=true;f.handlers.visibilitychange();f.handlers.pagehide();
 f.document.hidden=false;f.handlers.pageshow();f.handlers.visibilitychange();
 await f.finish();assert.deepEqual(f.requests,[f.first,f.second,f.second]);assert.match(f.text(),/Cliente dos/);
});
test('V4-01 cambio entre lectura y escritura de anulación conserva versión ajena y venta',async()=>{
 const f=setup(),key=(await f.independentCopy()).fbKey;
 f.stale(key,null);
 let snapshot;
 f.hooks.beforeRestPut=()=>{
  f.foreign(key,{estado:'convertido',ventaId:'V-FICT',ventaFbKey:'linked'});
  f.backend.db.root.sisventas.ventas.linked={presupuestoFbKey:key,total:121,comision:4,costo:52};
  snapshot=structuredClone(f.backend.db.root.sisventas);
 };
 await f.c.anularPptoDesdeTabla(key);
 assert.deepEqual(f.calls.restPut.map(call=>call.status),[412]);
 assert.deepEqual(f.backend.db.root.sisventas,snapshot);
});
test('V4-01 permiso retirado durante preparación impide anular',async()=>{
 const f=setup(),key=(await f.independentCopy()).fbKey,read=f.c.fbGet;
 const expected=structuredClone(f.backend.db.root.sisventas);
 f.c.fbGet=async ref=>{const value=await read(ref);f.c.tienePermiso=()=>false;return value};
 await f.c.anularPptoDesdeTabla(key);
 assert.equal(f.calls.sdkTransaction.length,0);
 assert.deepEqual(f.backend.db.root.sisventas,expected);
});
