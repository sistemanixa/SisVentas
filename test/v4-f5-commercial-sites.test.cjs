'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
function fixtures(id){
 if(id!=='./helpers/coordinated-backend.cjs')return require(id);
 return {async createCoordinatedBackend(...args){
  const b=await require(id).createCoordinatedBackend(...args);
  a.equal(b.state.sv_usuarios,undefined);
  b.state.sv_usuarios={u:{uid:'u',nombre:'Operador ficticio',rol:b.state.sv_chat_roles.u.rol,activo:true}};
  return b;
 }};
}
fixtures.resolve=require.resolve;
function reuse(path,until,exports){
 const code=fs.readFileSync(require.resolve(path),'utf8'),end=code.indexOf(until);
 a.ok(end>0);
 return vm.compileFunction(code.slice(0,end)+'\nreturn {'+exports+'};',['require','__dirname'])(fixtures,__dirname);
}
const {seed,operator,select,atAck,reopen,balances,shared,History}=reuse('./v4-f5-site-ack.test.cjs',
 'for(const drop of [false,true])test(', 'seed,operator,select,atAck,reopen,balances,shared,History');
const {principal,createServer,source,main,regional}=reuse('./sale-payment-history-service-parity.test.cjs',
 'function prepare(record,payments)','principal,createServer,source,main,regional');
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
function mount(s,o,mode){
 const {c}=o,original=c.fetch,urls=[],reads=[],commands=[];
 let checks=0,readBytes=0,httpBytes=0;
 function point(p){
  a.doesNotMatch(p,/^sv_sale_payment_history|^sisventas\/(ventas|pagos)$/);
  const value=s.db.point(p)??null;
  reads.push(p);readBytes+=bytes(value);
  return value;
 }
 const store={read:async p=>point(p),readQuery:a.fail,
  query:async(p,k,v)=>{a.deepEqual([p,k,v],['sv_usuarios','uid','u']);const user=s.db.point('sv_usuarios/u');
   const rows=user?.uid===v?{u:user}:{};reads.push('sv_usuarios/query');readBytes+=bytes(rows);return rows;},
  readAsUser:async(p,actor)=>{a.equal(actor.uid,'u');a.equal(actor.claims.uid,'u');return point(p);}};
 const auth={verifyIdToken:async(uid,recheck)=>{a.equal(uid,'u');a.equal(recheck,true);checks++;return {uid};}};
 const handler=mode==='main'?principal(auth,store):createServer({auth,store}).listeners('request')[0];
 const existing=c.SISVENTAS_FUNCTIONS;
 const signals=new EventTarget(),dispatch=c.document.dispatchEvent;
 c.document.addEventListener=signals.addEventListener.bind(signals);
 c.document.removeEventListener=signals.removeEventListener.bind(signals);
 c.document.dispatchEvent=event=>{dispatch(event);return signals.dispatchEvent(event);};
 c.fbAuth.currentUser.getIdToken=async()=>'u';
 c.document.getElementById('venta-detalle-view').style={};
 Object.assign(c,{AbortController,AbortSignal,structuredClone,location:{hash:'#/detalle'},_ventaDetalleActual:null,
  permisoModulo:k=>s.db.point('sv_permisos/admin/indiceModulos/'+k)===true,fbGet:a.fail,
  SISVENTAS_FUNCTIONS:{...existing,cotizadorProveedor:main,...(mode==='regional'?{salePaymentHistoryReader:regional}:{})}});
 c.fetch=async(url,opt)=>{
  const uri=new URL(url);
  if(opt.method!=='GET'){commands.push(uri.pathname);return original(url,opt);}
  a.equal(uri.origin,mode==='main'?main:regional);
  a.match(uri.pathname,/^\/comerciales\/ventas\/registro\/[ab]$/);
  a.equal(uri.search,'?para=pagos');a.equal(opt.cache,'no-store');a.equal(opt.headers.Authorization,'Bearer u');
  urls.push(uri.pathname.at(-1));
  const req={method:'GET',url:uri.pathname+uri.search,headers:{authorization:opt.headers.Authorization,origin:'https://ventas.sistemanixa.com'}};
  let status,answer;
  await handler(req,{setHeader(){},writeHead(n){status=n;},end(body){httpBytes+=Buffer.byteLength(body);answer=new Response(body,{status});}});
  a.equal(status,200,JSON.stringify([status,reads,await answer.clone().text()]));
  return answer;
 };
 vm.runInNewContext(source('js/core/commercial-ownership.js'),c);
 a.equal(c.SVSalePaymentHistorySDK,undefined);
 const api=c._svVentaPaymentHistoryReader=History.create(c);
 async function detail(k,paid){
  const prev=reads.length,n=urls.length,authBefore=checks;
  c._ventaDetalleActual=null;
  const opening=api.opening(()=>true),record=await opening.read(k);
  opening.commit(record);c._ventaDetalleActual=record;
  const history=await api.ensure(record);
  a.equal(history.status,'ready');a.equal(history.paidAmount,paid);
  a.equal(record.domicilioFbKey,k==='a'?'c':'other');
  a.equal(record.totalPagado??0,paid);
  a.equal(urls.length,n+1);a.equal(urls.at(-1),k);
  const batch=reads.slice(prev);
  a.equal(checks-authBefore,2);
  a.equal(batch.filter(p=>p==='sisventas/ventas/'+k).length,2);
  a.equal(batch.filter(p=>p.endsWith('/paymentRefs_v1/coverage')).length,2);
  a.equal(batch.filter(p=>p.startsWith('sisventas/pagos/')).length,history.payments.length*2);
  a.deepEqual(await api.ensure(record),history);
  a.equal(reads.length,prev+batch.length);a.equal(urls.length,n+1);
  return {record,history};
 }
 return {detail,api,commands,urls,stats:()=>({http:urls.length,checks,readBytes,httpBytes,reads:reads.length,byGroup:reads.reduce((m,p)=>{
  const g=p.startsWith('sisventas/')?p.split('/')[1]:p.split('/')[0];m[g]=(m[g]||0)+1;return m;},{})})};
}
for(const mode of ['main','regional'])for(const drop of [false,true])test('F5 comercial · '+mode+(drop?' sin respuesta':' confirmado')+' · Cuenta cambia sede al cobrar, Cobranzas anula y Cuenta verifica',async t=>{
 const s=await seed(t),o=await operator(s,'cuenta',150.25),form=await select(s,o);
 const v=mount(s,o,mode);
 const before=await v.detail('b',0);
 await atAck(s,o,()=>o.start(),form.change,drop);form.check();
 if(!drop){
  a.equal(v.api.state(before.record).status,'idle');
  a.equal(v.api.outdated(before.record),true);
 }else a.equal(o.notices.some(n=>n.startsWith('✓')),false);
 const docs=shared(s);const first=v.stats();v.api.dispose();
 await reopen(s,o,drop,1);
 const u=await operator(s,'cobranzas',1,o.session);
 const w=mount(s,u,mode);
 const paidA=await w.detail('a',100),paidB=await w.detail('b',50.25);
 const second=w.stats();
 const list=await balances(s);
 a.equal(list.account.balanceCents,4975);a.equal(list.collection.debtCents,4975);
 const key=paidB.history.payments[0].fbKey;
 await atAck(s,u,()=>u.c.anularPago(key),()=>{},drop);
 if(!drop){
  a.equal(w.api.state(paidB.record).status,'idle');a.equal(w.api.outdated(paidB.record),true);
 }else a.equal(u.notices.some(n=>n.startsWith('✓')),false);
 a.equal(w.api.outdated(paidA.record),false);
 w.api.dispose();
 await reopen(s,u,drop,2);
 const next=await operator(s,'cuenta',1,u.session),view=mount(s,next,mode);
 const result=await balances(s);
 a.equal(result.account.balanceCents,10000);a.equal(result.collection.debtCents,10000);
 a.deepEqual(result.rows.map(r=>r.balanceCents),[0,10000]);
 a.deepEqual((await view.detail('a',100)).history,paidA.history);
 const cancelled=await view.detail('b',0);
 a.equal(cancelled.history.payments[0].anulado,true);
 a.deepEqual(shared(s),docs);a.equal(s.requests.length,2);a.equal(s.db.count(),2);
 const third=view.stats();
 await new Promise(setImmediate);a.deepEqual(view.stats(),third);view.api.dispose();
 a.equal(s.checks.length,drop?2:0);
 a.deepEqual([first.http,second.http,third.http],[1,2,2]);
 a.deepEqual([v.commands,w.commands,view.commands],[['/laboral/capacidades','/cobranzas/operacion'],['/laboral/capacidades','/cobranzas/operacion'],[]]);
 console.log('F5_COMMERCIAL_SITES',JSON.stringify({mode,drop,receiptChecks:s.checks.length,first,second,third,commands:[v.commands,w.commands,view.commands]}));
});
