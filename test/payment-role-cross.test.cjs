'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync(require.resolve('./payment-entry-idempotency.test.cjs'),'utf8');
const {fixture,flush}=new Function('require',src.slice(0,src.indexOf("for(const kind of"))+';return {fixture,flush}')(require);
const Recovery=require('../js/core/labor-write-recovery');
function change(c,mode){
 if(mode==='actor'){
  c.document.dispatchEvent({type:'sisventas:session-ended'});
  c.currentUserUid='other';c.fbAuth.currentUser={uid:'other'};
 }else{
  c.currentRole='tecnico';c.PERMISOS_ROLES.tecnico={indiceRevision:2};
  c.document.dispatchEvent({type:'sisventas:role-changed'});
 }
}
for(const kind of ['cuenta','cobranzas'])for(const mode of ['actor','role']){
 const slot=kind==='cuenta'?'_ccPagoIntento':'_cobroIntento';
 test(kind+' pending '+mode,async t=>{
  const f=fixture(kind),{c}=f,store=new Map(),checks=[];
  c.sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  c.SISVENTAS_FUNCTIONS={cotizadorProveedor:'https://demo.invalid'};
  c.SVServiceAuth={headers:async()=>({})};
  c.fetch=async(url,{body})=>{
   a.equal(url,'https://demo.invalid/laboral/operacion');checks.push(JSON.parse(body));
   return {ok:true,status:200,json:async()=>({ok:true,status:'confirmed'})};
  };
  const r=c.SVLaborWriteRecovery=Recovery.create(c);
  const writer=c.registrarCobrosCanonicos;
  c.registrarCobrosCanonicos=options=>r.execute({id:'fixture-123',uid:'u',digest:'a'.repeat(64)},()=>writer(options),()=>{});
  const run=f.start();await flush();a.equal(f.calls.length,1);a.equal(r.state().status,'unknown');
  change(c,mode);await run;
  const pending=r.restore();
  if(mode==='actor'){
   a.equal(pending,null);a.equal(c[slot],null);a.equal((await r.check()).status,'none');a.equal(checks.length,0);
  }else{
   a.throws(()=>c._cobroReiniciarIntento(kind),{code:'SV_LABOR_PENDING_OPERATION'});
   a.equal((await r.check()).status,'confirmed');a.equal(checks.length,1);a.equal(r.state(),null);
  }
  a.equal(f.calls.length,1);a.ok(!c.printed);
  a.doesNotMatch(JSON.stringify([f.notices,...store.values(),checks]),/Cliente ficticio|V-1|Efectivo/);
  t.diagnostic(JSON.stringify({intentRetained:!!c[slot]?.datos,notices:f.notices,disabled:f.button.disabled}));
 });
 test(kind+' paid secondary failure '+mode,async t=>{
  const f=fixture(kind),{c}=f;f.setError(null);c.registrarActividad=()=>{throw Error('secondary');};
  await f.start();a.equal(c[slot].confirmado,true);
  f.notices.length=0;change(c,mode);
  if(mode==='role'){await f.start();a.equal(f.calls.length,1);}
  a.doesNotMatch(JSON.stringify(f.notices),/Cliente ficticio|V-1|Efectivo/);
  t.diagnostic(JSON.stringify({confirmed:c[slot]?.confirmado??false,lastReceipt:!!c._ultimoPago,disabled:f.button.disabled,notices:f.notices}));
 });
}
for(const mode of ['actor','role'])test('Cobranzas render after '+mode+' must retire prior receipt',async()=>{
 const f=fixture('cobranzas'),{c}=f;f.setError(null);
 await f.start();a.equal(f.calls.length,1);a.ok(c._ultimoPago);
 change(c,mode);
 let opened=false;
 Object.assign(c,{logoImpresionActualUrl:()=>'',nombreClienteVigente:v=>v.cliente,escapeHTML:String,formatoMedioPago:String,_cobroAbrirRecibo(html){opened=html.includes('V-1')||html.includes('Cliente ficticio');}});
 require('./helpers/app-functions.cjs').load(c,['imprimirRecibo']);
 c.imprimirRecibo();a.equal(opened,false);
});
for(const kind of ['cobranzas','cuenta'])test(kind+' confirmed attempt under another role must not suggest new payment',async()=>{
 const f=fixture(kind);f.setError(null);f.c.registrarActividad=()=>{throw Error('secondary');};
 await f.start();a.equal(f.calls.length,1);
 f.notices.length=0;change(f.c,'role');await f.start();
 a.equal(f.calls.length,1);
 a.doesNotMatch(f.notices.join(' '),/ya está guardado|abrí una nueva carga/i);
});
for(const kind of ['cuenta','cobranzas'])for(const event of ['permissions-changed','role-changed','database-changed','session-ended'])test(kind+' retired form '+event,async()=>{
 const f=fixture(kind),{c}=f;
 await f.start();a.equal(f.calls.length,1);
 c.document.dispatchEvent({type:'sisventas:'+event});
 a.equal(c._ccPagoIntento,null);a.equal(c._cobroIntento,null);
 f.notices.length=0;await f.start();
 a.equal(f.calls.length,1);a.doesNotMatch(f.notices.join(' '),/guardado|Cliente ficticio|V-1/);
});
test('history receipt revalidates context without another event',()=>{
 const {c}=fixture('cobranzas');let delivered=0;
 Object.assign(c,{_historialPagosActual:[{fbKey:'p',venta:'V-1',monto:40,cliente:'Cliente ficticio'}],logoImpresionActualUrl:()=>'',nombreClienteVigente:v=>v.cliente,escapeHTML:String,formatoMedioPago:String,_cobroAbrirRecibo(){delivered++;}});
 require('./helpers/app-functions.cjs').load(c,['verReciboDesdeHistorial','imprimirRecibo']);
 c.verReciboDesdeHistorial(0);a.equal(delivered,1);
 c.fbDB={};c.imprimirRecibo();a.equal(delivered,1);a.equal(c._ultimoPago,null);a.equal(c._ultimoPagoVenta,null);
});
test('history-only role revocation removes original and prevents another render',()=>{
 const {c}=fixture('cobranzas');let delivered=0;
 Object.assign(c,{_historialPagosActual:[{fbKey:'p',venta:'V-1',monto:40,cliente:'Cliente ficticio'}],logoImpresionActualUrl:()=>'',nombreClienteVigente:v=>v.cliente,escapeHTML:String,formatoMedioPago:String,_cobroAbrirRecibo(){delivered++;}});
 require('./helpers/app-functions.cjs').load(c,['verReciboDesdeHistorial','imprimirRecibo']);
 c.verReciboDesdeHistorial(0);a.equal(delivered,1);
 change(c,'role');a.equal(c._ultimoPago,null);a.equal(c._ultimoPagoVenta,null);a.equal(c._ultimoPagoId,'');
 c.verReciboDesdeHistorial(0);c.imprimirRecibo();a.equal(delivered,1);
});
test('database retirement closes the existing receipt without printing',async()=>{
 const f=fixture('cobranzas');f.setError(null);await f.start();
 let closed=0;
 f.nodes['cobro-recibo-visor']={open:true,close(){closed++;this.open=false;}};
 f.c.fbDB={};
 for(let i=0;i<2;i++)f.c.document.dispatchEvent({type:'sisventas:database-changed'});
 a.equal(closed,1);a.equal(f.c._ultimoPago,null);a.equal(f.c._ultimoPagoVenta,null);
});

function visorDePrueba(){
 const {c}=fixture('cobranzas'),vm=require('node:vm');
 const events=new EventTarget(),frame=new EventTarget(),dialog=new EventTarget();
 const base={app:{options:{databaseURL:'demo-a'}}};
 Object.assign(dialog,{style:{},setAttribute(){},querySelector:q=>q==='iframe'?frame:{},
  showModal(){this.open=true;},close(){this.open=false;},remove(){this.removed=true;}});
 Object.assign(c,{fbDB:base,document:Object.assign(events,{getElementById:()=>null,createElement:()=>dialog,querySelector:()=>null,body:{appendChild(){}}}),
  addEventListener(){},removeEventListener(){},svCapturarContextoOperacion:()=>()=>true,
  _ultimoPagoVigente:()=>true,_ultimoPago:{fbKey:'p',venta:'V-1',cliente:'Ficticio',monto:40},_ultimoPagoVenta:{},
  logoImpresionActualUrl:()=>'',nombreClienteVigente:v=>v.cliente,escapeHTML:String,formatoMedioPago:String});
 require('./helpers/app-functions.cjs').load(c,['_cobroAbrirRecibo','imprimirRecibo']);
 c.imprimirRecibo();a.equal(dialog.open,true);
 const effects=[];let done;
 const wait=()=>new Promise(resolve=>{done=resolve;});
 const child={window:{frameElement:frame,SVPrintLayout:{ready:wait,pdf:wait},focus(){effects.push('focus');},print(){effects.push('print');}},
  document:{getElementById:()=>({cloneNode:()=>({style:{},querySelectorAll:()=>[]})})},
  File:class{},html2pdf(){},navigator:{canShare:()=>true,share(){effects.push('share');}},alert(){effects.push('alert');}};
 vm.runInNewContext(frame.srcdoc.match(/<script>(async function imprimirVistaRecibo[\s\S]+?)<\/script>/)[1],child);
 return {events,dialog,frame,c,base,child,effects,finish:()=>done()};
}
for(const event of ['database-changed','session-changed','role-changed','permissions-changed','session-ended']){
 test('open receipt retired synchronously on '+event,async()=>{
  const f=visorDePrueba();
  f.events.dispatchEvent(new Event('sisventas:'+event));
  a.equal(f.dialog.open,false);a.equal(f.dialog.removed,true);
  await f.child.imprimirVistaRecibo({});await f.child.pdfRecibo(true,{});
  a.deepEqual(f.effects,[]);
 });
}
for(const mode of ['print','share','download']){
 test('late '+mode+' ignores detached receipt after base change',async()=>{
  const f=visorDePrueba();
  const result=mode==='print'?f.child.imprimirVistaRecibo({}):f.child.pdfRecibo(mode==='share',{});
  if(mode==='share')f.c.fbDB={};else f.base.app.options.databaseURL='demo-b';
  f.child.window.frameElement=null;f.finish();await result;
  a.equal(f.dialog.removed,true);a.deepEqual(f.effects,[]);
 });
}
test('late frame load retires receipt after silent base switch',()=>{
 const f=visorDePrueba();f.c.fbDB={};f.frame.dispatchEvent(new Event('load'));
 a.equal(f.dialog.removed,true);
});
