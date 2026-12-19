'use strict';
// Sólo contratos de lectura. Sin listen(), red, SDK real ni cambios de permisos.
const {test}=require('node:test');
const a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {fixture}=require('./helpers/commercial-ownership-fixtures.cjs');
const {source:appSource}=require('./helpers/active-app').readActiveApp();
const {createServer}=require('../cotizador/sale-payment-read-server');
const {createCommercialOwnership}=require('../cotizador/commercial-ownership');
const {createBusinessAuth}=require('../cotizador/user-access');
const {create:readDB}=require('../cotizador/dashboard-rtdb-read-db');
const Index=require('../cotizador/payment-membership-index');
const Projection=require('../cotizador/sale-payment-history-projection');
const file=p=>path.join(__dirname,'..',p);
const source=p=>fs.readFileSync(file(p),'utf8').replace(/\r\n/g,'\n');
const route='/comerciales/ventas/registro/one?para=pagos';
const regional=appSource.match(/salePaymentHistoryReader:\s*'([^']+)'/)[1];
const main=appSource.match(/cotizadorProveedor:\s*'([^']+)'/)[1];
const base='sv_sale_payment_history/v1/',sale='sisventas/ventas/one';
const paths=[base+'records/one',sale,base+'current/one'];
const clone=structuredClone;

// Ejecutar sólo la rama comercial de index.js. No importar el arranque del servidor.
function principal(auth,store){
 const db=readDB({store});
 const commercialOwnership=createCommercialOwnership({db,enabled:true,scopedReads:true,
  auth:createBusinessAuth(auth,db),queryReader:store.query,readAsUser:store.readAsUser});
 const code=source('cotizador/index.js');
 const begin=code.indexOf("if(pathname.startsWith('/comerciales/')){");
 const end=code.indexOf('\n  }',begin);
 a.ok(begin>=0&&end>begin&&code.slice(begin,end).includes('sale-payment-history-v1'));
 const handler=vm.runInNewContext('(async(req,res)=>{const requestUrl=new URL(req.url,"http://localhost"),pathname=requestUrl.pathname;'+
  code.slice(begin,end+4)+'\n})',{URL,commercialOwnership,laborRuntime:{store},
  require:createRequire(file('cotizador/index.js')),send(res,status,body){res.writeHead(status);res.end(JSON.stringify(body));}});
 return handler;
}
function prepare(record,payments){
 const root=fixture().db.root;
 Object.assign(root.sisventas,{ventas:{one:record},pagos:payments});
 for(const [p,value] of Object.entries(Index.buildIndex(payments,{generation:'parity-fixture',ready:true}).patch)){
  const keys=p.split('/');let node=root;
  for(const part of keys.slice(0,-1))node=node[part]??={};
  node[keys.at(-1)]=value;
 }
 return root;
}
function service(kind,root){
 const read=async p=>clone(p.split('/').reduce((r,k)=>r?.[k],root)??null);
 const store={read,readQuery:a.fail,query:async(p,k,v)=>{
  a.deepEqual([p,k,v],['sv_usuarios','uid','a']);return {a:clone(root.sv_usuarios.a)};
 },readAsUser:async(p,actor)=>{
  a.equal(actor.uid,'a');a.equal(actor.claims.uid,'a');return read(p);
 }};
 const auth={verifyIdToken:async (uid,recheck)=>{a.equal(uid,'a');a.equal(recheck,true);return {uid};}};
 const handle=kind==='regional'?createServer({auth,store}).listeners('request')[0]:principal(auth,store);
 return async (url,options)=>{
  a.equal(url,(kind==='regional'?regional:main)+route);
  a.equal(options.method,'GET');a.equal(options.cache,'no-store');
  a.equal(options.headers.Authorization,'Bearer a');
  if(kind==='regional')a.equal(options.redirect,'error');
  const req={method:'GET',url:route,headers:{authorization:options.headers.Authorization,
   origin:kind==='regional'?'https://ventas.sistemanixa.com':'http://127.0.0.1:8080'}};
  let status,response;
  await handle(req,{setHeader(){},writeHead(n){status=n;},end(body){response=new Response(body,{status});}});
  return response;
 };
}
function client(t,mode,record,payments){
 const sdk=mode==='sdk',calls=[],app={};
 const root=prepare(clone(record),clone(payments));
 const data={[sale]:clone(record)};
 if(sdk){
  const snapshot={sales:root.sisventas.ventas,payments:root.sisventas.pagos,
   index:Index.INDEX_ROOT.split('/').reduce((o,k)=>o[k],root)};
  const view=Index.normalizeRtdb(Projection.prepare(snapshot)[Projection.ROOT]);
  data[paths[0]]=view.records.one;
  data[paths[2]]=view.current.one;
 }
 const invoke=sdk?null:service(mode,root);
 const env={document:Object.assign(new EventTarget(),{getElementById:()=>({style:{}})}),
  currentUserUid:'a',currentRole:'vendedor',PERMISOS_ROLES:{vendedor:{indiceRevision:1}},
  permisoModulo:k=>k==='detalle',location:{hash:'#/detalle'},_ventaDetalleActual:null,
  fbAuth:{app,currentUser:{uid:'a',getIdToken:async()=>'a'}},fbDB:{app},
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:main,...(mode==='regional'?{salePaymentHistoryReader:regional}:{})},
  SVSalePaymentHistorySDK:sdk,AbortController,AbortSignal,structuredClone,
  fetch:async(url,options)=>{calls.push(url);return invoke(url,options);},
  fbRef:(db,p)=>{a.equal(db,env.fbDB);return p;},fbGet:async p=>{calls.push(p);return {val:()=>clone(data[p])};}};
 env.window=env;
 for(const name of ['commercial-ownership','commercial-money.v1','sale-payment-history.v1'])
  vm.runInNewContext(source('js/core/'+name+'.js'),env);
 const api=env.SVSalePaymentHistory.create(env);
 t.after(()=>api.dispose());
 return {api,env,calls,data};
}
const record={id:'V-001',responsableUid:'a',total:100,conversionId:'cycle-1'};
const globalRows={
 oneA:{ventaFbKey:'one',monto:'0.1',obs:'Seña',comprobante:{data:'SINTETICO'}},
 oneB:{ventaFbKey:'one',monto:0.2,medio:'Caja'},
 voidA:{ventaFbKey:'one',monto:3,anulado:true},
 voidB:{ventaFbKey:'one',monto:5,estado:'ANULADO'},
 other:{ventaFbKey:'two',ventaId:'V-001',monto:80}
};
const globalDto={source:'global',paidAmount:0.3,payments:[
 {fbKey:'oneA',monto:0.1,nota:'Seña',hasReceipt:true},
 {fbKey:'oneB',monto:0.2,medio:'Caja',hasReceipt:false},
 {fbKey:'voidA',monto:3,anulado:true,hasReceipt:false},
 {fbKey:'voidB',monto:5,estado:'ANULADO',hasReceipt:false}
]};
const embedded=[{id:7,monto:15},{id:7,monto:2,referencia:'Cuota'},{monto:5}];
const cases=[
 ['global prevalece sobre embebidos, sin sumar anulados ni datos ajenos',
  {...record,totalPagado:0.3,pagos:embedded},globalRows,globalDto],
 ['orden de presentación global por clave con referencias técnicas y comerciales',
  {...record,totalPagado:6},{z:{ventaId:'V-001',monto:4},a:{ventaFbKey:'one',monto:2}},
  {source:'global',paidAmount:6,payments:[{fbKey:'a',monto:2,hasReceipt:false},{fbKey:'z',monto:4,hasReceipt:false}]}],
 ['embebidos sin clave o con ID repetido',{...record,totalPagado:22,pagos:embedded},{},
  {source:'embedded',paidAmount:22,payments:[{id:7,monto:15,hasReceipt:false},
   {id:7,monto:2,nota:'Cuota',hasReceipt:false},{monto:5,hasReceipt:false}]}],
 ['mapa RTDB histórico ordenado sin inventar referencias globales',
  {...record,pagos:{z:{monto:9,anulado:true},a:{monto:7}}},{},
  {source:'embedded',paidAmount:7,payments:[{monto:7,hasReceipt:false},{monto:9,anulado:true,hasReceipt:false}]}],
 ['histórico sin detalle',{id:'V-002',responsableUid:'a',pagado:8.5},{},{source:'legacy',paidAmount:8.5,payments:[]}],
 ['sin pagos',{...record,totalPagado:0},{},{source:'legacy',paidAmount:0,payments:[]}]
];
for(const [name,saleRow,payments,history] of cases)test('Historial de venta, paridad de apertura y relectura · '+name,async t=>{
 for(const mode of ['regional','main','sdk']){
  const {api,env,calls}=client(t,mode,saleRow,payments);
  const opening=api.opening(()=>true);
  const row=await opening.read('one');
  a.deepEqual(clone(row),{...saleRow,fbKey:'one'},mode);
  opening.commit(row);env._ventaDetalleActual=row;
  const expected={status:'ready',complete:true,...history};
  a.deepEqual(clone(api.state(row)),expected,mode);
  a.deepEqual(clone(await api.ensure(row)),expected,mode);
  const reads=mode==='sdk'?paths:[(mode==='regional'?regional:main)+route];
  a.deepEqual(calls,reads);
  api.reset();
  const pending=api.ensure(row);
  a.equal(api.state(row).payments,null);
  a.equal(api.ensure(row),pending);
  a.deepEqual(clone(await pending),expected,mode);
  a.deepEqual(calls,reads.concat(reads));
 }
});
// El servicio resuelve vínculos antiguos que el SDK no puede comprobar con sus tres puntos.
for(const [name,link] of [['autor',{creadaPorUid:'a'}],['presupuesto',{presupuestoFbKey:'budget'}]]){
 test('Sin responsable explícito, sólo HTTP verifica el vínculo por '+name,async t=>{
  for(const mode of ['regional','main','sdk']){
   const {api,env,calls}=client(t,mode,{id:'V-X',...link,totalPagado:15},{});
   const row=env._ventaDetalleActual={fbKey:'one'};
   const state=await api.ensure(row);
   if(mode==='sdk'){
    a.equal(state.status,'error');
    a.equal(state.payments,null);
    a.deepEqual(calls,paths.slice(0,2));
   }else{
    a.deepEqual(clone(state),{status:'ready',source:'legacy',payments:[],paidAmount:15,complete:true});
    a.deepEqual(calls,[(mode==='regional'?regional:main)+route]);
   }
  }
 });
}
for(const [name,invalid] of [['ciclo vacío',{conversionId:''}],['identidad numérica',{id:0}]]){
 test('El productor excluye una venta con '+name+' antes de que pueda publicarse el corte',t=>{
  a.throws(()=>client(t,'sdk',{...record,...invalid},{}),{code:'SV_HISTORY_REVIEW'});
 });
}
test('La reasignación prevalece sobre el creador anterior en los tres lectores',async t=>{
 for(const mode of ['regional','main','sdk']){
  const reassigned={...record,creadorOriginalUid:'a',responsableUid:'b'};
  const {api,env,calls}=client(t,mode,reassigned,globalRows);
  const row=env._ventaDetalleActual={fbKey:'one'};
  const status=await api.ensure(row);
  a.equal(status.status,'error',mode);a.equal(status.payments,null);
  a.deepEqual(calls,mode==='sdk'?paths.slice(0,2):[(mode==='regional'?regional:main)+route]);
 }
});
for(const fault of ['revision','importe','cuenta','ciclo','revocación','lectura fallida'])test('SDK sin sustitución por HTTP · '+fault,async t=>{
 const {api,env,calls,data}=client(t,'sdk',record,globalRows);
 const row=env._ventaDetalleActual={fbKey:'one'};
 const original=env.fbGet;
 env.fbGet=async p=>{
  if(p===paths[2]&&fault==='revision')data[p].revision++;
  if(p===paths[2]&&fault==='revocación')env.PERMISOS_ROLES.vendedor.indiceRevision++;
  if(p===paths[2]&&fault==='lectura fallida'){calls.push(p);throw Error('Lectura interrumpida');}
  return original(p);
 };
 if(fault==='cuenta')env.fbAuth.app={};
 if(fault==='importe')data[paths[0]].paymentHistory.paidAmount=8.3;
 if(fault==='ciclo')data[sale].conversionId='cycle-2';
 const result=await api.ensure(row);
 a.equal(result.status,fault==='revocación'?'idle':'error');
 a.equal(api.state(row).payments,null);
 a.deepEqual(calls,paths.slice(0,fault==='cuenta'?0:['importe','ciclo'].includes(fault)?2:3));
 if(fault==='lectura fallida'){
  env.fbGet=original;
  a.equal((await api.ensure(row,null,{retry:true})).status,'ready');
  a.deepEqual(calls,paths.concat(paths));
 }
});

test('Un historial incompleto nunca se transforma en saldo cero',()=>{
 const {paymentHistory}=require('../cotizador/commercial-sale-payments');
 for(const pagos of [{a:5},[false],[''],42,{z:{monto:1,ventaFbKey:'other'}}]){
  a.throws(()=>paymentHistory({pagos}, {...record,fbKey:'one'}, []),{code:'SV_COMMERCIAL_PAYMENT_HISTORY_CHANGED'});
 }
 a.equal(paymentHistory({totalPagado:0,pagado:10},record,[]).paidAmount,0);
});
