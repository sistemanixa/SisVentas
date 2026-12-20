'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createBackend,apply}=require('./helpers/labor-ui-flow.cjs');
const {createLaborGuard}=require('../cotizador/labor-guard');
const {createPaymentCommands}=require('../cotizador/payment-commands');
const Pages=require('../cotizador/commercial-pages-projections'),Accounts=require('../cotizador/client-account-projections');
const id=require('../cotizador/client-account-projection').hash('client:c');
const Index=require('../cotizador/payment-membership-index');
const Account=require('../js/core/client-account-reader.v1'),Commercial=require('../js/core/commercial-pages-reader.v1');
const read=name=>fs.readFileSync(require.resolve(name),'utf8').replace(/\r\n/g,'\n');
const prelude=read('./sale-payment-history-rebuild-ui.test.cjs').split("test('Cobro confirmado con historial pendiente")[0];
const {lab}=vm.compileFunction(prelude+'\nreturn {lab};',['require'])(require);
const cc=read('../js/modules/client-account-host.v1'),cob=read('../js/modules/collections-indexed-host.v1');
function part(s,first,next){const start=s.indexOf(first),end=s.indexOf(next,start+1);a.ok(start>=0&&end>start,first);return s.slice(start,end);}
const noop=()=>{};
async function fixture(route,change=false){
 const ventas={s:{id:'V-001',clienteFbKey:'c',cliente:'Persona',total:100,fecha:'2026-12-01',responsableUid:'u'}};
 const clients={c:{nombre:'Persona'}},data={sales:ventas,payments:{},owner:()=> 'u',generation:'local-test'};
 const f=createBackend({ventas,clientes:clients,pagos:{}});
 const config={schema:1,ready:true,generation:data.generation};
 apply(f.state,{...Index.buildIndex({},{generation:'post-payment',ready:true}).patch,
  ...(await Pages.prepare({...data,nativeCollections:true})).patch,
  ...(await Accounts.prepare({...data,customers:{clients,index:{},structures:{}}})).patch,
  sv_commercial_pages_config:{...config,nativeCollectionsReady:true,nativeCollectionsSchema:1},
  sv_client_accounts_config:config});
 const db={ref:path=>({get:async()=>({val:()=>f.get(path)})})},store=f.store;
 const guard=createLaborGuard({store,commercialPages:true,clientAccounts:true});
 const server=createPaymentCommands({authorize:f.gateway.authorize,db,store,guard,enabled:true,paymentView:true});
 const p=lab().page(),root=p.c,paths=[],calls=[];
 delete root.SVSalePaymentHistorySDK;
 root.location.hash='#/'+route;
 root.SISVENTAS_FUNCTIONS={cotizadorProveedor:'https://fixture.invalid',paymentReceiptViewVersion:1,paymentReceiptInline:false};
 root.fetch=async(url,opts)=>{
  const path=new URL(url).pathname;paths.push(path);
  const actor=await f.gateway.authorize({url,method:opts.method,headers:{authorization:opts.headers.Authorization}});
  if(path==='/laboral/capacidades')return Response.json({ok:true,payments:{version:1,enabled:true,recoveryVersion:1},adminExpense:{version:1,enabled:false}});
  a.equal(path,'/cobranzas/operacion');
  const command=JSON.parse(opts.body);a.equal(command.kind,'registrar');
  return Response.json(await server.execute(actor,command));
 };
 const capture=()=>({route,auth:root.fbAuth.currentUser,uid:'u',db:root.fbDB,role:root.currentRole,permissionRevision:1,canReadAccounts:true,canReadPayments:true,online:true});
 const sdk={ref:(_,path)=>path,orderByKey:noop,limitToFirst:v=>v,limitToLast:v=>v,query:(ref,...args)=>{a.equal(args.at(-1),50);return ref;},
  get:async path=>{calls.push(path);const value=f.get(path);
   if(change&&path.includes('/coverage'))value.revision+=calls.filter(v=>v===path).length-1;
   return {val:()=>value};}};
 const nodes={},el=name=>name==='modal-pago-cuenta'?null:nodes[name]??={style:{},querySelectorAll:()=>[],querySelector:()=>({}),replaceChildren:noop,removeAttribute:noop,setAttribute:noop,hasAttribute:()=>false,closest:()=>({appendChild:noop}),insertBefore:noop};
 const env={route:()=>route,root,document:{getElementById:el,hidden:false},doc:{hidden:false},capture,active:()=>true,el,epoch:0,pending:null,observed:'',listPending:false,
  text:(k,v)=>{el(k).textContent=v;},money:v=>String(v/100),esc:String,same:()=>true,enabled:true,metadata:null,metadataContext:null,annulling:new Map(),
  presentation:null,state:null,blockedView:noop,projectionAvailable:()=>true,watch:noop,watchClient:noop,paintList:noop,beginList:noop,endList:noop,
  list:{stack:[],rows:[]},detail:{id,stack:[],cursor:null},detailSequence:0,totals:null,sourceTokens:[],sources:()=>[],selectedClient:null,
  preparedSales:null,claimed:true,verifiedList:null,revealRetainedProjection:noop,status:noop,pager:noop,receiptButtons:()=>'',restorePaymentRow:noop,
  reportFailure:e=>{if(!change)throw e;env.failed=e.code;},prepareScope:async()=>false,sameWriteActor:()=>true};
 root.svMesLocalISO=()=> '2026-12';root.SVCollectionSearchModel=require('../js/core/collection-search-model.v1');
 const account=route==='cuentacorriente';
 if(account){
  env.reader=Account.create({capture,sdk});
  vm.runInNewContext(part(cc,'async function load(resetPage','function retirePaymentForm(')+'\n'+part(cc,'async function refresh()','function wrap('),env);
 }else{
  env.reader=Commercial.create({capture,sdk});
  vm.runInNewContext(part(cob,'const observedNewer=', 'const active=')+'\n'+part(cob,'function beginList(', 'async function start(')+'\n'+part(cob,'async function refresh(','function canRetainView('),env);
 }
 let refresh,startRead;
 root.document.addEventListener('sisventas:commercial-write-confirmed',()=>{startRead=performance.now();refresh=env.refresh();});
 return async()=>{
  const start=performance.now();
  await root.SVFinancialCommands.register({grupoPago:'grupo',montoTotal:30,origen:account?'cuenta_corriente':'cobranzas',
   solicitudes:[{ventaFbKey:'s',pagoKey:'one',monto:30,pago:{fecha:'2026-12-01',medio:'Efectivo',clienteFbKey:'c'}}]});
  await refresh;
  const stop=performance.now();
  a.deepEqual(paths,['/laboral/capacidades','/cobranzas/operacion']);
  a.deepEqual(p.messages,[]);a.equal(f.commits.length,1);a.equal(root.SVLaborWriteRecovery.state(),null);
  a.equal(f.get('sisventas/ventas/s/totalPagado'),30);
  if(change){
   if(account)a.equal(env.failed,'SV_PAGE_CHANGED');
   else a.match(el('cob-contador').textContent,/datos cambiaron/);
   a.notEqual(el(account?'cc-saldo':'cob-met-pendiente').textContent,'70');
   return;
  }
  a.equal(el(account?'cc-saldo':'cob-met-pendiente').textContent,'70',JSON.stringify([p.messages,calls,el('cob-contador').textContent]));
  a.match(el(account?'cc-movimientos':'pagos-tbody').innerHTML,/V-001/);
  a.match(el(account?'cc-movimientos':'pagos-tbody').innerHTML,/70/);
  return {ms:stop-start,refreshMs:stop-startRead,paths,calls,store:f.reads.length};
 };
}
for(const route of ['cuentacorriente','cobranzas'])test('Cobro y saldo vigente · '+route,async()=>{
 const repeat=process.env.SV_REFRESH_SAMPLE==='5'?5:1,results=[];
 if(repeat>1)await (await fixture(route))();
 for(let i=0;i<repeat;i++)results.push(await (await fixture(route))());
 if(repeat===1){
  const {calls}=results[0];
  a.equal(calls.length,route==='cuentacorriente'?9:5);
  a.equal(calls.filter(path=>path.includes('/coverage')).length,2);
  await (await fixture(route,true))();
 }
 const median=k=>results.map(r=>r[k]).sort((a,b)=>a-b)[Math.floor(repeat/2)];
 console.log(JSON.stringify({route,ms:median('ms'),refreshMs:median('refreshMs'),sdk:results[0].calls.length,store:results[0].store,results}));
});
