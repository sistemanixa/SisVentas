'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const Financial=require('../js/core/financial-commands'),Recovery=require('../js/core/labor-write-recovery');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {createSaleDeleteHttpAdapter}=require('../cotizador/sale-delete-http-adapter');
const source=require('./helpers/active-app').readActiveApp().source;
const start=source.indexOf('async function eliminarVenta('),end=source.indexOf('async function anularVenta(',start);
async function fixture({enabled=true,loseAck=false,changeSession=false}={}){
 const sale={fbKey:'s',id:'V-FIXTURE',total:100,fecha:'2026-11-01',clienteFbKey:'c',cliente:'Persona ficticia',responsableUid:'u',items:[{costoUnitarioCompra:12}],factura:{cae:'fixture'},notaCredito:{cae:'credit-fixture'}};
 const backend=await createCoordinatedBackend({ventas:{s:sale},pagos:{p:{ventaFbKey:'s',monto:20,fecha:'2026-11-01'}},ordenes_trabajo:{ot:{ventaFbKey:'s',clienteFbKey:'c',responsableUid:'u',fecha:'2026-11-01'}},comprobantesVenta:{f:{cae:'credit-fixture'}},stock:{p:{cantidad:7}},comisiones:{c:{monto:9}}}),calls=[],messages=[],ui=[],storage=new Map();let lost=false;
 apply(backend.state,{'sv_permisos/admin':{indiceVersion:2,indiceModulos:{venta:true,ordentrabajo:true},acciones:{ventas:{eliminar:true},ot:{eliminar:true}}}});
 require('./helpers/sale-delete-financial-evidence.cjs').install(backend);backend.store.saleDeleteFenceReady=true;
 backend.store.saleDeleteActivityFenceReady=true;
 const adapter=createSaleDeleteHttpAdapter({authorize:async()=>({uid:'u',claims:{uid:'u'}}),guard:backend.guard,store:backend.store,enabled});
 const root={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},crypto:crypto.webcrypto,navigator:{onLine:true},fbDB:{},fbRef:(_,path)=>path,fbGet:async path=>({val:()=>backend.get(path)}),svCapturarContextoOperacion:()=>()=>root.currentUserUid==='u',ventasList:[sale],SP_DATA:{},
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async()=>({Authorization:'Bearer fixture'})},
  sessionStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},document:{addEventListener(){},removeEventListener(){},dispatchEvent(){}},
  tienePermiso:()=>true,notify:message=>messages.push(message),svConfirm:async()=>true,ventaTieneNotaCreditoActiva:()=>true,
  _ventaMostrarProcesoPantalla:()=>({finalizar:()=>ui.push('finalized')}),volverListaVentas:()=>ui.push('returned'),
  SVCommercialOwnership:{captureWriteContext:()=>({uid:'u'}),isWriteContext:context=>root.currentUserUid===context.uid,confirmDelete:()=>ui.push('deleted')},
  fbUpdate:()=>assert.fail('legacy SDK update'),fbRemove:()=>assert.fail('legacy SDK remove'),fbSet:()=>assert.fail('legacy SDK set'),
  async fetch(url,options){
   const body=JSON.parse(options.body);calls.push({url,body});
   if(url.endsWith('/laboral/capacidades'))return Response.json({ok:true,payments:{enabled:false,version:1},adminExpense:{enabled:false,version:1},saleDelete:{enabled,version:1}});
   if(url.endsWith('/laboral/operacion'))return Response.json({ok:true,status:backend.get('sv_labor_receipts/'+body.id)?'confirmed':'rejected'});
   if(url.endsWith('/comerciales/ventas/eliminacion/impacto')){
    const reply=await adapter.handle({method:'POST',url:'/comerciales/ventas/eliminacion/impacto'},body);
    return Response.json(reply.body,{status:reply.statusCode});
   }
   assert(url.endsWith('/comerciales/ventas/eliminar'));
   const reply=await adapter.handle({method:'POST',url:'/comerciales/ventas/eliminar'},body),result=reply.body;
   if(changeSession)root.currentUserUid='other';
   if(loseAck&&!lost){lost=true;throw Error('lost transport ACK fixture');}
   return Response.json(result);
  }
 };
 root.window=root;root.SVLaborWrites=require("../js/core/labor-writes").create(root);root.SVLaborWriteRecovery=Recovery.create(root);root.SVFinancialCommands=Financial.create(root);vm.createContext(root);vm.runInContext(source.slice(start,end)+'\n'+require('./helpers/app-functions.cjs').functionSource('spLeerReclamoParaDesvincular'),root);
 return {root,backend,calls,messages,ui};
}
async function until(check){for(let attempt=0;attempt<200;attempt++){if(check())return;await new Promise(resolve=>setTimeout(resolve,2));}assert.fail('fixture did not reach recovery');}
test('real UI and transport disabled capability never mutate or locally acknowledge',async()=>{const f=await fixture({enabled:false});await f.root.eliminarVenta('s');assert.equal(f.backend.commits.length,0);assert.deepEqual(f.ui,[]);assert.match(f.messages.at(-1),/No se eliminó la venta/);assert.equal(f.calls.length,1);assert(f.backend.get('sisventas/ventas/s'));});
test('real UI cascades through adapter and coordinated projections preserving fiscal, stock and commissions',async()=>{const f=await fixture(),before={fiscal:f.backend.get('sisventas/comprobantesVenta'),stock:f.backend.get('sisventas/stock'),commissions:f.backend.get('sisventas/comisiones')};await f.root.eliminarVenta('s');assert.equal(f.backend.commits.length,1,JSON.stringify(f.messages));assert.deepEqual(f.ui,['deleted','returned','finalized']);assert.deepEqual({fiscal:f.backend.get('sisventas/comprobantesVenta'),stock:f.backend.get('sisventas/stock'),commissions:f.backend.get('sisventas/comisiones')},before);assert.equal(f.calls.filter(call=>call.url.endsWith('/comerciales/ventas/eliminar')).length,1);assert.equal(f.backend.get('sisventas/pagos/p'),null);assert.equal(f.backend.get('sisventas/ordenes_trabajo/ot'),null);const P=require('../cotizador/client-account-projection');assert.equal(f.backend.get(P.ROOT+'/totals/all/balanceCents'),0);assert.equal(f.backend.get('sv_commercial_pages/v1/records/sales/s'),null);});
test('uncertain ACK recovery reuses receipt and original command ID without another commit',async()=>{const f=await fixture({loseAck:true}),pending=f.root.eliminarVenta('s');await until(()=>f.root.SVLaborWriteRecovery.state());const attempt=f.root.SVLaborWriteRecovery.state();await f.root.SVLaborWriteRecovery.check(attempt.id);await pending;assert.equal(f.backend.commits.length,1);const sent=f.calls.filter(call=>call.url.endsWith('/comerciales/ventas/eliminar'));assert.equal(sent.length,2);assert.equal(sent[0].body.id,sent[1].body.id);assert(f.ui.includes('deleted'));});
test('session change after commit suppresses local UI acknowledgement',async()=>{const f=await fixture({changeSession:true});await f.root.eliminarVenta('s');assert.equal(f.backend.commits.length,1);assert(!f.ui.includes('deleted'));assert(!f.ui.includes('returned'));assert(f.ui.includes('finalized'));});
test('real coordinated cascade retires account members and all three history sources atomically',async()=>{
 const f=await fixture(),History=require('../cotizador/client-history-model'),Accounts=require('../cotizador/client-account-projection');
 assert.equal(f.backend.get(History.ROOT+'/state/records'),3);assert.equal(f.backend.get(Accounts.ROOT+'/totals/all/balanceCents'),8000);
 await f.root.eliminarVenta('s');assert.equal(f.backend.commits.length,1);assert.equal(f.backend.get(History.ROOT+'/state/records'),0);for(const [domain,id]of [['ventas','s'],['pagos','p'],['ordenes_trabajo','ot']])assert.equal(f.backend.get(History.ROOT+'/sources/'+domain+'/'+id),null);assert.equal(f.backend.get(Accounts.ROOT+'/sources/sales/s'),null);assert.equal(f.backend.get(Accounts.ROOT+'/sources/payments/p'),null);assert.equal(f.backend.get(Accounts.ROOT+'/totals/all/balanceCents'),0);
});

test('double click while original is loading starts one confirmation and command',async()=>{const f=await fixture(),get=f.root.fbGet;let release;const held=new Promise(resolve=>release=resolve);let calls=0,confirmations=0;f.root.fbGet=async path=>{calls++;await held;return get(path);};f.root.svConfirm=async()=>{confirmations++;return true;};const first=f.root.eliminarVenta('s'),second=f.root.eliminarVenta('s');assert.equal(calls,1);release();await Promise.all([first,second]);assert.equal(calls,2);assert.equal(confirmations,1);assert.equal(f.backend.commits.length,1);assert.deepEqual(Object.keys(f.root._ventasEliminacionEnCurso),[]);});
test('leaving the sales route during original lookup never starts a destructive command',async()=>{const f=await fixture(),get=f.root.fbGet;f.root.location={hash:'#/detalle'};f.root.fbGet=async path=>{const value=await get(path);f.root.location.hash='#/clientes';return value;};await f.root.eliminarVenta('s');assert.equal(f.backend.commits.length,0);assert.equal(f.calls.length,0);assert.deepEqual(Object.keys(f.root._ventasEliminacionEnCurso),[]);});

for(const approved of [false,true])test('admin deletion confirms once and never requests stock restoration '+approved,async()=>{
 const f=await fixture(),attempts=[],confirmations=[];f.root.svConfirm=async(message)=>{confirmations.push(message);return approved;};
 f.root.SVFinancialCommands.deleteSale=async(key,record,options)=>{attempts.push({key,options});return {ventaKey:key};};
 await f.root.eliminarVenta('s');assert.equal(confirmations.length,1);assert.match(confirmations[0],/Esta acción no repone stock.*la eliminación se bloquea/);assert.equal(attempts.length,approved?1:0);
 if(approved){assert.equal(attempts[0].options,undefined);assert(f.ui.includes('deleted'));}else assert(!f.ui.includes('deleted'));
 assert.equal(f.backend.commits.length,0);
});
for(const code of ['SV_LABOR_COMMIT_UNKNOWN','SV_SALE_DELETE_ACTIVITY','SV_SALE_DELETE_AUTH'])test('another rejection never offers physical undo '+code,async()=>{
 const f=await fixture();let confirmations=0,attempts=0;f.root.svConfirm=async()=>{confirmations++;return true;};f.root.SVFinancialCommands.deleteSale=async()=>{attempts++;throw Object.assign(Error('Rejected'),{code,statusCode:409});};
 await f.root.eliminarVenta('s');assert.equal(confirmations,1);assert.equal(attempts,1);assert(!f.ui.includes('deleted'));assert.equal(f.backend.commits.length,0);
});
test('session change during admin confirmation never starts deletion or stock restoration',async()=>{const f=await fixture();let confirmations=0,attempts=0;f.root.svConfirm=async()=>{confirmations++;f.root.currentUserUid='other';return true;};f.root.SVFinancialCommands.deleteSale=async()=>{attempts++;return {ventaKey:'s'};};await f.root.eliminarVenta('s');assert.equal(confirmations,1);assert.equal(attempts,0);assert(!f.ui.includes('deleted'));assert.equal(f.backend.commits.length,0);});
for(const concurrent of [false,true])for(const general of [0,1,5])test((concurrent?"during confirmation ":"before preview ")+"delivered"+' custody blocks deletion without changing stock, sale or OT at balance '+general,async()=>{
 const f=await fixture(),original={general,reservado:4,consumido:0,asignaciones:{other:{reservado:4,consumido:0}}};
 const delivered=require('../cotizador/ot-physical-confirmation-model').confirm({kind:'delivery',inventory:original,productKey:'x',otKey:'ot',rowKey:'0',allocation:'s',beforeDelivered:0,targetDelivered:2,beforeInstalled:0,targetInstalled:0,heldByOthers:0,operationId:'delivery-1',at:1,actor:{uid:'u',role:'admin',allowed:true}});
 const order={id:'OT-FICTICIA',ventaFbKey:'s',custodiaIniciada:true,custodiaRendida:false,custodiaTecnico:'Técnico',materiales:[{productoKey:'x',productoFbKey:'x',pid:'P-X',cod:'P-X',desc:'Ficticio',qty:3,punit:12,sub:36,disc:0,costoCapturadoEn:1,costoOrigen:'original',costoTotalCompra:21,costoUnitarioCompra:7,costoUnitarioPresupuestado:7,costoVersion:1,esManoDeObra:false,garantiaConfig:{tipo:'proveedor',meses:12},garantiaLinea:'proveedor',imagenUrl:'https://fixture.invalid/product.png',orden:0,vendida:3,entregada:2,instalada:0,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:true,custodiaClasificada:false,stockPendiente:false,stockRegistro:delivered.receipt,stockRevision:delivered.revision,entregadoEn:1}],remitosEntrega:{'delivery-1':{id:'delivery-1',otId:'OT-FICTICIA',items:[{index:0,productoKey:'x',ventaFbKey:'s',cantidad:2}]}},audit:[{tipo:'entrega_materiales',operationId:'delivery-1'}]};
 let before;const deliver=()=>{apply(f.backend.state,{'sisventas/ordenes_trabajo/ot':order,'sisventas/inventario_operativo/x':delivered.inventory});before=structuredClone(f.backend.state.sisventas);};if(!concurrent)deliver();
 let confirmations=0;f.root.svConfirm=async()=>{confirmations++;if(concurrent)deliver();return true;};
 await f.root.eliminarVenta('s');
 assert.equal(f.backend.commits.length,0);
 assert.equal(confirmations,concurrent?1:0);
 assert.deepEqual(f.backend.state.sisventas,before);
 assert(!f.ui.includes('deleted'));
 assert(!f.ui.includes('returned'));
 assert.match(f.messages.at(-1),/conserva materiales o trazas físicas/);
 const posts=f.calls.filter(c=>c.url.endsWith('/comerciales/ventas/eliminar'));
 assert.equal(posts.length,concurrent?1:0);
 if(concurrent)assert.equal(Object.hasOwn(posts[0].body,'undoUnperformedDelivery'),false);
});

for(const existing of [true,false])test('sale checks the original claim and chooses its corresponding protected command '+existing,async()=>{
 const f=await fixture(),sale=f.backend.get('sisventas/ventas/s');sale.reclamoKey='claim';sale.reclamoFbKey='claim';
 apply(f.backend.state,{'sisventas/ventas/s':sale,'sisventas/reclamos/claim':existing?{id:'R-FICTICIO'}:null});
 const confirmations=[],detaches=[];
 f.root.svConfirm=async message=>{confirmations.push(message);return true;};
 f.root.SVFinancialCommands.detachClaimChild=async(...args)=>{detaches.push(args);return {detachedKind:'sale'};};
 const before=f.backend.get('sisventas');await f.root.eliminarVenta('s');
 assert.equal(confirmations.length,1);assert.equal(f.backend.commits.length,existing?0:1);
 if(existing){
  assert.deepEqual(f.backend.get('sisventas'),before);
  assert.match(confirmations[0],/reclamo y su historial se conservarán/);
  assert.equal(detaches.length,1);assert.equal(detaches[0][0].fbKey,'claim');
  assert.equal(detaches[0][1].fbKey,'s');assert.equal(detaches[0][2],'sale');
 }else assert.equal(f.backend.get('sisventas/ventas/s'),null);
});
for(const answer of [true,false])test('impacto sin mutación, respuesta '+answer,async()=>{
 const f=await fixture(),before=structuredClone(f.backend.state),dialogs=[],requests=[];
 const adapter=createSaleDeleteHttpAdapter({authorize:async()=>({uid:'u',claims:{uid:'u'}}),guard:f.backend.guard,store:f.backend.store,enabled:true});
 f.root.fetch=async(url,options)=>{
  const path=new URL(url).pathname;requests.push(path);
  assert.equal(path,'/comerciales/ventas/eliminacion/impacto');
  const result=await adapter.handle({method:'POST',url:path},JSON.parse(options.body));
  assert.deepEqual(Object.keys(result.body.impact).sort(),['agenda','expectedHash','ordenes','pagos','presupuestos','total','ventaKey']);
  return Response.json(result.body);
 };
 f.root.svConfirm=async msg=>{dialogs.push(msg);return answer};
 await f.root.previsualizarEliminacionVenta('s');
 assert.equal(dialogs.length,1,JSON.stringify(f.messages));
 for(const re of [/V-FIXTURE/,/Total registrado: 100/,/Cobros: 1/,/trabajo: 1/,/Agenda: 0/,/vinculados: 0/])assert.match(dialogs[0],re);
 assert.equal(requests.length,1);assert.equal(f.backend.commits.length,0);
 assert.deepEqual(f.backend.state,before);assert.deepEqual(f.ui,[]);
});

for(const change of ['base','sesion','vinculo','rol','incompleto'])test('impacto sin mutación rechaza '+change,async()=>{
 const f=await fixture(),requests=[],dialogs=[];
 const store=Object.create(f.backend.store);let lookups=0,auth=0;
 store.read=async path=>{
  const value=await f.backend.store.read(path);
  if(path==='sisventas/pagos'&&change==='vinculo'&&++lookups===2)return {};
  return value;
 };
 const adapter=createSaleDeleteHttpAdapter({authorize:async()=>{auth++;return {uid:change==='rol'&&auth>1?'otro':'u',claims:{uid:'u'}}},guard:f.backend.guard,store,enabled:true});
 f.root.fetch=async(url,options)=>{
  const path=new URL(url).pathname;requests.push(path);
  if(path!=='/comerciales/ventas/eliminacion/impacto')throw Error('Operación inesperada');
  const result=await adapter.handle({method:'POST',url:path},JSON.parse(options.body));
  if(change==='base')f.root.fbDB={};
  if(change==='sesion')f.root.currentUserUid='otro';
  if(change==='incompleto')delete result.body.impact.pagos;
  return Response.json(result.body);
 };
 f.root.svConfirm=async msg=>{dialogs.push(msg);return false};
 await f.root.previsualizarEliminacionVenta('s');
 assert.deepEqual(requests,['/comerciales/ventas/eliminacion/impacto']);
 if(change==='vinculo')assert.equal(lookups,2);
 if(change==='rol')assert.ok(auth>=2);
 assert.equal(dialogs.length,0);assert.equal(f.backend.commits.length,0);
 assert.deepEqual(f.ui,[]);
});
test('aviso de eliminación distingue entrega no realizada, regularización y devolución física sin enviar',async()=>{
 const f=await fixture(),before=structuredClone(f.backend.state),dialogs=[];
 const fetch=f.root.fetch;f.root.fetch=(url,init)=>{assert(url.endsWith("/eliminacion/impacto"));return fetch(url,init)};
 f.root.svConfirm=async message=>{dialogs.push(message);return false;};
 await f.root.eliminarVenta('s');
 assert.equal(dialogs.length,1);
 const text=dialogs[0];
 assert.match(text,/Esta acción no repone stock/);
 assert.match(text,/si la entrega no se realizó.*remito/i);
 assert.match(text,/solo vuelve al stock lo descontado/i);
 assert.match(text,/regularización.*se anula.*sin sumar unidades/i);
 assert.match(text,/si el material se entregó.*vuelva físicamente/i);
 assert.doesNotMatch(text,/\d+\s*(unidades|artículos)|reintegro:\s*\d/i);
 assert.equal(f.calls.length,1);assert(f.calls[0].url.endsWith("/eliminacion/impacto"));assert.equal(f.backend.commits.length,0);
 assert.deepEqual(f.backend.state,before);assert.deepEqual(f.ui,[]);
});

for(const field of ['id','conversionId','presupuestoFbKey','detail','database']){
 test('delete refuses a different conversion before confirmation · '+field,async()=>{
  const {root,calls,backend}=await fixture();
  const current=structuredClone(backend.get('sisventas/ventas/s'));
  const old={...current,fbKey:'s',conversionId:'first',presupuestoFbKey:'budget'};
  root.ventasList=[old];root._ventaDetalleActual={...old};
  if(field==='detail')root._ventaDetalleActual.conversionId='other';
  let prompts=0;
  root.svConfirm=async()=>{prompts++;return false;};
  root.fbGet=async()=>{
   const newer={...old};
   if(field==='database')root.fbDB={};
   else if(field!=='detail')newer[field]='other';
   Object.assign(old,newer);
   return {val:()=>newer};
  };
  await root.eliminarVenta('s');
  assert.equal(prompts,0);assert.equal(calls.length,0);
  assert.deepEqual(backend.get('sisventas/ventas/s'),current);
 });
}
