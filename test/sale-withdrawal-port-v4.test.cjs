'use strict';
const a=require('node:assert/strict'),test=require('node:test'),path=require('node:path');
const {fixture}=require('./helpers/sale-withdrawal-v4.cjs');
const {load}=require('./helpers/app-functions.cjs');
const folder=process.env.SV_WITHDRAWAL_DIR||path.resolve(__dirname,'../cotizador');
const service=name=>require(path.join(folder,name));
const Port=service('sale-withdrawal-http-v4'),{digest,createLaborGuard}=service('labor-guard');
async function ui({active=true,lost=false,linked=false}={}){
 const f=await fixture(true),notes=[],prompts=[],calls=[],mem=new Map();
 if(linked)f.state.sisventas.ordenes={oc:{id:'OC-1',ventaFbKey:'s',estado:'recibida',recepciones:{first:{cantidad:1}}}};
 const M=service('sale-delete-target-index');
 const prepared=await M.prepare(Object.fromEntries(M.roots.map(p=>[p,f.get(p)])),{generation:'demo-target-withdrawal'});
 require('./helpers/labor-ui-flow.cjs').apply(f.state,prepared.patch);
 f.store.exists=async p=>f.get(p)!==null;
 f.store.saleDeleteTargetedEvidence=service('sale-delete-targeted-evidence').create({store:f.store});
 f.store.saleDeleteFinancialEvidence=service('sale-financial-dependencies-provider').create();
 const guard=createLaborGuard({store:f.store,commercialPages:true,operationalSummaries:true,clientAccounts:true,clientHistory:false,saleFinancialDependencies:false,saleDeleteRelations:true,saleDeleteActivity:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const auth={verifyIdToken:async(_,revoked)=>{a.equal(revoked,true);return {uid:'u',svAccessVersion:1};}};
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const authorize=service('sale-delete-authorization').create({auth,db,enabled:true});
 const options={store:f.store,guard,authorize,enabled:true};
 const legacy=service('sale-delete-http-adapter').createSaleDeleteHttpAdapter(options);
 const custody={storage:{insertOnce:(k,v)=>f.storage.insertOnce(k,v),lookup:k=>f.storage.lookup(k)},databaseId:'demo',cutId:'cut',access:async actor=>{
  a.equal(actor.uid,'u');return f.session;
 }};
 const web=Port.create({...options,legacy,custody:active?custody:null});
 const gateway=service('labor-write-gateway').createLaborWriteGateway({guard,store:f.store,enabled:true});
 const recovered=Promise.withResolvers();
 const c={fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},fbAuth:{currentUser:{uid:'u'}},currentRole:'admin',currentUserUid:'u',
  PERMISOS_ROLES:f.state.sv_permisos,document:new EventTarget(),svCapturarContextoOperacion:()=>()=>true,crypto:require('node:crypto').webcrypto,
  ventasList:[{...f.sale,fbKey:'s'}],notify:m=>notes.push(m),svConfirm:async m=>{prompts.push(m);return true;},
  SVServiceAuth:{headers:async()=>({authorization:'Bearer synthetic'})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://demo.invalid'},
  sessionStorage:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)},
  tienePermiso:p=>p==='ventas.eliminar',fbGet:async p=>({val:()=>structuredClone(f.get(p))}),fbRef:(_,p)=>p,
  spLeerReclamoParaDesvincular:async()=>null,ventaTieneNotaCreditoActiva:()=>false,
  SVCommercialOwnership:{captureWriteContext:()=>true,isWriteContext:()=>true,confirmDelete:()=>{}},
  SVLaborWrites:{hash:async x=>digest(x)},_ventaMostrarProcesoPantalla:()=>({finalizar(){}}),volverListaVentas(){},CustomEvent,
  fetch:async(url,opt)=>{
   const route=new URL(url).pathname,body=JSON.parse(opt.body),req={url:route,method:opt.method,headers:opt.headers};
   calls.push(route);
   if(route==='/laboral/operacion'){
    const response=await gateway.resolve(await authorize(req),body);
    return {ok:true,status:200,json:async()=>response};
   }
   const result=await web.handle(req,body);
   if(lost&&route===Port.paths.confirm)throw Error('lost');
   return {ok:true,status:result.statusCode,json:async()=>result.body};
  }};
 c.window=c;c.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(c);
 c.document.addEventListener('sisventas:labor-write-recovery',e=>{if(e.detail?.status==='unknown')recovered.resolve(e.detail);});
 c.SVFinancialCommands=require('../js/core/financial-commands').create(c);
 load(c,['eliminarVenta','_svVigenciaBajaDetalle']);
 return {c,f,web,prompts,calls,notes,recovered,run:preview=>c.eliminarVenta('s',preview)};
}
test('sin custodia conserva impacto, sin diálogo de envío ni escritura',async()=>{
 const t=await ui({active:false});await t.run(true);a.equal(t.prompts.length,1,t.notes.join(' '));
 await t.run(false);a.equal(t.prompts.length,1);a.match(t.notes.at(-1),/custodia/);
 a.deepEqual(t.calls,[Port.paths.impact,Port.paths.impact]);a.equal(t.f.commits.length,0);
});
for(const lost of [false,true])test('retiro desde el controlador con acuse perdido '+lost,async()=>{
 const t=await ui({lost}),run=t.run(false);
 if(lost){
  await Promise.race([t.recovered.promise,run.then(()=>a.fail(t.notes.join(' ')))]);
  await t.run(false);a.equal(t.prompts.length,1);
  a.equal((await t.c.SVLaborWriteRecovery.check()).status,'confirmed');
 }
 await run;
 a.match(t.notes.at(-1),/respaldo verificado/);a.equal(t.f.commits.length,1);
 a.deepEqual(t.calls,[Port.paths.impact,Port.paths.confirm,...(lost?['/laboral/operacion',Port.paths.resolve]:[])]);
 a.deepEqual(t.f.get('sisventas/ventas/t'),t.f.other);
});
test('recepción vinculada preserva venta y OC antes del diálogo',async()=>{
 const t=await ui({linked:true}),before=structuredClone(t.f.state);
 await t.run(false);a.deepEqual(t.calls,[Port.paths.impact]);a.equal(t.prompts.length,0);
 a.equal(t.f.slots.size,0);a.deepEqual(t.f.state,before);
});
for(const bad of ['oculto','error','tardio'])test('ausencia íntegra del índice financiero '+bad,async()=>{
 const t=await ui(),f=t.f;
 const appear=()=>{f.state.sv_sale_financial_dependencies={v1:{records:{incompleto:true}}};};
 if(bad==='oculto')appear();
 if(bad==='error')f.store.exists=async()=>{throw Error('lectura no disponible');};
 if(bad==='tardio'){
  const insert=f.storage.insertOnce;
  f.storage.insertOnce=(k,v)=>{const ok=insert(k,v);appear();return ok;};
  const body={ventaKey:'s',expectedHash:digest(f.sale)},req=url=>({method:'POST',url,headers:{authorization:'Bearer synthetic'}});
  const {version,...r}=(await t.web.handle(req(Port.paths.impact),body)).body.withdrawal;
  await a.rejects(t.web.handle(req(Port.paths.confirm),r),{code:'SV_SALE_DELETE_LIVE_ABSENCE_REQUIRED'});
  a.equal(f.slots.size,1);
 }else {await t.run(false);a.equal(t.prompts.length,0);a.equal(f.slots.size,0);}
 a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas/ventas/s'),f.sale);
});
