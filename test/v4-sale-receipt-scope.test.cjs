'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {functionSource} = require('./helpers/app-functions.cjs');
const {create} = require('../js/core/sale-payment-history.v1.js');
const {source} = require('./helpers/active-app').readActiveApp();
const button = new Function('p','estadoHistorialPagos','tieneComprobantePago','escapeHTML',
  source.match(/var comprobantePagoBtn = .+/)[0]+'\nreturn comprobantePagoBtn;');
async function fixture(kind='global') {
  const sale={fbKey:'ppto_X',id:'V1',conversionId:'first',presupuestoFbKey:'X'};
  const payments=['pay','two'].map(fbKey=>({fbKey,monto:40,hasReceipt:true}));
  const reads=[], opened=[], messages=[], view={style:{}};
  const env={document:Object.assign(new EventTarget(),{getElementById:()=>view}),
    currentUserUid:'fake',currentRole:'admin',fbAuth:{currentUser:{uid:'fake'}},fbDB:{},
    PERMISOS_ROLES:{admin:{indiceRevision:1}},location:{hash:'#/detalle'},
    _ventaDetalleActual:sale,permisoModulo:()=>true,fbRef:(_,path)=>path,
    SVCommercialOwnership:{request:async()=>({ok:true,record:sale,fbKey:sale.fbKey,
      paymentHistory:{schema:1,source:kind,payments,paidAmount:80,complete:true}})}};
  const reader=env._svVentaPaymentHistoryReader=create(env);
  await reader.ensure(sale);
  const state=reader.state(sale);
  assert.equal(state.status,'ready');
  const original={ventaFbKey:'ppto_X',ventaId:'V1',monto:40,comprobanteRef:'own'};
  const documentStarted=Promise.withResolvers();
  env.fbGet=async path=>{
    reads.push(path);
    if(path.includes("/cobros_adjuntos/")) documentStarted.resolve();
    return {val:()=>path.includes('/pagos/')?{...original,comprobanteRef:path.endsWith('/two')?'second':original.comprobanteRef}:{data:path}};
  };
  const ctx=vm.createContext({window:env,_cobroPagoPorKey:()=>null,notify:m=>messages.push(m),
    abrirVisorComprobanteSistema:file=>opened.push(file.data)});
  for(const name of ['_cobroRutasComprobante','verOAdjuntarDocumentoCobro'])vm.runInContext(functionSource(name),ctx);
  const buttons=payments.map(p=>({isConnected:true,dataset:{paymentKey:p.fbKey}}));
  const click=(i=0)=>ctx.verOAdjuntarDocumentoCobro(payments[i].fbKey,true,buttons[i]);
  return {started:documentStarted.promise,env,reader,reads,opened,original,click,messages,buttons,html:button(payments[0],state,true,String)};
}
test('embedded identifiers cannot open a global receipt',async()=>{
  const f=await fixture('embedded');
  assert.doesNotMatch(f.html,/verOAdjuntar/);
  await f.click();
  assert.deepEqual(f.reads,[]);
});
test('closed payment list, double click resolves one original and one document',async()=>{
  const f=await fixture();
  assert.match(f.html,/verOAdjuntar/);
  await Promise.all([f.click(),f.click()]);
  assert.deepEqual(f.reads,['sisventas/pagos/pay','sisventas/cobros_adjuntos/own']);
  assert.deepEqual(f.opened,['sisventas/cobros_adjuntos/own']);
});
test('mismatched original stops before attachment lookup',async()=>{
  for(const change of [{ventaFbKey:'other'},{ventaId:'V2'},{conversionId:'second'},{monto:99},{fbKey:'other'},{comprobanteRef:'../other'}]){
    const f=await fixture();
    Object.assign(f.original,change);
    await f.click();
    assert.deepEqual(f.opened,[]);
    assert.equal(f.reads.length,1);
    assert.equal(f.messages.length,1);
  }
});
test('stale document, selection, session or history cannot reopen the viewer',async()=>{
  for(const change of [f=>f.env._ventaDetalleActual={...f.env._ventaDetalleActual},
    f=>f.env._ventaDetalleActual.conversionId='new',f=>f.buttons[0].isConnected=false,
    f=>f.env._svOperacionesSesionEpoch=1,f=>f.reader.reset(),f=>f.env.permisoModulo=()=>false]){
    const f=await fixture();
    const pending=f.click();
    await Promise.race([f.started,pending.then(()=>assert.fail('missing attachment request'))]);
    assert.equal(f.reads.length,2);
    change(f);
    await pending;
    assert.deepEqual(f.opened,[]);
    assert.deepEqual(f.messages,[]);
  }
});
test('second payment supersedes late first response',async()=>{
  const f=await fixture();
  const first=f.click();
  await Promise.race([f.started,first.then(()=>assert.fail('missing attachment request'))]);
  await Promise.all([first,f.click(1)]);
  assert.deepEqual(f.opened,['sisventas/cobros_adjuntos/second']);
});

test('the real history callback only repaints the last selection once', async()=>{
  const f=await fixture(), {env,reader}=f;
  const calls=[], painted=[];
  env.SVCommercialOwnership.request=()=>{
    const d=Promise.withResolvers();
    calls.push(d);
    return d.promise;
  };
  const ctx=vm.createContext({window:env,ventasList:[],renderDetalleVenta:r=>{
    painted.push(r.id);
    env._ventaDetalleActual=r;
  }});
  vm.runInContext(functionSource('_svAplicarHistorialPagosVenta'),ctx);
  const a={fbKey:'same',id:'old'}, b={fbKey:'same',id:'new'};
  const answer=record=>({ok:true,record,fbKey:'same',paymentHistory:{
    schema:1,source:'global',payments:[],paidAmount:0,complete:true}});
  env._ventaDetalleActual=a;
  const first=reader.ensure(a,ctx._svAplicarHistorialPagosVenta);
  env._ventaDetalleActual=b;
  const second=reader.ensure(b,ctx._svAplicarHistorialPagosVenta);
  const repeat=reader.ensure(b,ctx._svAplicarHistorialPagosVenta);
  assert.equal(calls.length,2);
  calls[1].resolve(answer(b));
  await Promise.all([second,repeat]);
  calls[0].resolve(answer(a));
  await first;
  assert.deepEqual(painted,['new']);
  assert.equal(env._ventaDetalleActual.id,'new');
  reader.dispose();
});
