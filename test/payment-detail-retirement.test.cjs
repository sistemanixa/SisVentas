'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(){
 const node=()=>({style:{},setAttribute(){},removeAttribute(){},replaceChildren(){this.textContent='';},append(){}});
 const panel=node(),doc=Object.assign(new EventTarget(),{hidden:false,readyState:'loading',getElementById:id=>id==='venta-detalle-view'?panel:null,createElement:node,createTextNode:String});
 let deliver,signal,calls=0;
 const started=new Promise(resolve=>{signal=resolve;});
 const env={crypto:require('node:crypto').webcrypto,document:doc,location:{hash:'#/detalle'},currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},currentRole:'vendedor',fbDB:{},PERMISOS_ROLES:{vendedor:{indiceRevision:1}},permisoModulo:()=>true,
 SVCommercialPagesReader:{create:({detailRead})=>({reset(){},lookup:async()=>({id:'s'}),detail:async(k,id)=>({record:await detailRead(k,id),summary:{key:id}})})},
 SVCommercialOwnership:{request(){calls++;signal();return new Promise(resolve=>{deliver=()=>resolve({ok:true,record:{fbKey:'s',id:'V1',total:100},paymentHistory:{schema:1,source:'global',complete:true,paidAmount:20,payments:[{fbKey:'p',monto:20,hasReceipt:false}]}});});}},
 verDetalleVenta(){env._ventaDetalleActual=env.ventasList[0];env._ventaDetActualId='V1';panel.textContent='Saldo '+(100-env._svVentaPaymentHistoryReader.state(env._ventaDetalleActual).paidAmount);}};
 const context=vm.createContext({window:env,document:doc,location:env.location,structuredClone,TextEncoder,crypto:require('node:crypto').webcrypto});
 for(const file of ['core/sale-payment-history.v1.js','modules/sales-indexed-host.v1.js'])vm.runInContext(fs.readFileSync(require.resolve('../js/'+file),'utf8'),context);
 return {env,panel,started,deliver:()=>deliver(),calls:()=>calls,open:()=>env.SVCommercialPagesHost.openSale('V1')};
}
for(const event of ['database-changed','role-changed','permissions-changed','session-changed','session-ended']){
 for(const early of [true,false])test(event+' retires '+(early?'opening':'visible balance'),async()=>{
  const f=fixture(),e=f.env,job=f.open();await Promise.race([f.started,job.then(()=>{throw Error('Apertura interrumpida')})]);
  if(!early){f.deliver();await job;assert.equal(f.panel.textContent,'Saldo 80');}
  const old=e._ventaDetalleActual;
  const owner=event==='permissions-changed'?e.PERMISOS_ROLES.vendedor:e;
  const key=({'database-changed':'fbDB','role-changed':'currentRole','permissions-changed':'indiceRevision'})[event]||'currentUserUid';
  const prior=owner[key];owner[key]=key==='fbDB'?{}:key==='indiceRevision'?2:'otro';
  e.document.dispatchEvent(new Event('sisventas:'+event));
  owner[key]=prior;
  if(early){f.deliver();await job;}
  assert.equal(f.panel.textContent,'');assert.equal(e._ventaDetalleActual,null);assert.equal(e._ventaDetActualId,null);
  assert.equal(e._svPagedSaleDetail,null);assert.equal(e._svVentaPaymentHistoryReader.state(old).status,'idle');
  assert.equal(f.calls(),1);
 });
}

for(const event of ['database-changed','role-changed','permissions-changed','session-changed','session-ended']){
 test(event+' permanent change during lookup never presents the late original',async()=>{
  const f=fixture(),e=f.env,job=f.open();
  await Promise.race([f.started,job.then(()=>assert.fail('Opening ended before reading'))]);
  if(event==='database-changed')e.fbDB={};
  else if(event==='role-changed')e.currentRole='tecnico';
  else if(event==='permissions-changed')e.PERMISOS_ROLES.vendedor.indiceRevision++;
  else {e.currentUserUid='otro';e.fbAuth.currentUser={uid:'otro'};}
  e.document.dispatchEvent(new Event('sisventas:'+event));
  f.deliver();await job;
  assert.doesNotMatch(f.panel.textContent||'',/Saldo 80/);
  assert.equal(e._ventaDetalleActual,null);assert.equal(e._svPagedSaleDetail,null);
  assert.equal(f.calls(),1);
 });
 test(event+' cannot reuse a ready projection when the same object returns',async()=>{
  const f=fixture(),e=f.env,job=f.open();
  await Promise.race([f.started,job.then(()=>assert.fail('Opening ended before reading'))]);
  f.deliver();await job;
  const old=e._ventaDetalleActual,reader=e._svVentaPaymentHistoryReader;
  assert.equal(reader.state(old).paidAmount,20);
  e.document.dispatchEvent(new Event('sisventas:'+event));
  e._ventaDetalleActual=old;
  assert.equal(reader.state(old).status,'idle');assert.equal(f.calls(),1);
 });
 test(event+' retires pending ordinary detail callback on return',async()=>{
  const f=fixture(),e=f.env;
  const reader=e._svVentaPaymentHistoryReader=e.SVSalePaymentHistory.create(e);
  const old=e._ventaDetalleActual={fbKey:'s',id:'V1'};
  const source=fs.readFileSync(require.resolve('../js/app.v4.0.0.js'),'utf8');
  let paints=0;
  const context={window:e,ventasList:[old],renderDetalleVenta(){paints++;}};
  vm.runInNewContext(source.slice(source.indexOf('function _svAplicarHistorialPagosVenta('),source.indexOf('function reintentarHistorialPagosVenta(')),context);
  const result=reader.ensure(old,context._svAplicarHistorialPagosVenta);
  await f.started;
  e.document.dispatchEvent(new Event('sisventas:'+event));
  e._ventaDetalleActual=old;
  f.deliver();await result;
  assert.equal(paints,0);assert.equal(context.ventasList[0],old);assert.equal(f.calls(),1);
 });
}
