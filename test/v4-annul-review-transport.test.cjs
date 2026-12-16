'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const {createUI}=require('./helpers/v4-oc-annul-dom.fixture.cjs');
const Endpoint=require('../cotizador/purchase-receipt-transport-v4');
const Transport=require('../js/core/v4/receipt-transport');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const code='SV_OC_RECEIPT_ORIGIN_REVIEW';
const operationId='ui-annul-1',action='annul',review={action,operationId,status:'rejected',code};
const serviceOrigin='https://service.invalid',databaseURL='https://db.invalid';
async function setup(mode,kind='incorrect-entry'){
 const x=await fixture({partialTrial:true}),{tree,f}=x;
 const trace={sent:0,applies:0};
 const businessAuth=require('../cotizador/user-access').createBusinessAuth({
  verifyIdToken:async(token,revoked)=>{a.equal(token,'fictional');a.ok(revoked);return {uid:'actor',svAccessVersion:8}}
 },{ref:()=>({get:async()=>({val:()=>tree.sv_access_resets.actor})})});
 const handle=Endpoint.create({businessAuth,databaseURL,Adapter,Projection,Joint,now:()=>300,readFresh:x.read,
  async atomicCommit(plan){
   trace.applies++;
   if(mode==='conflict')throw Object.assign(Error(),{code:'SV_OC_RECEIPT_CONFLICT'});
   if(mode==='late-review')throw Object.assign(Error(),{code:'SV_PURCHASE_ANNUL_REVIEW',statusCode:409});
   return f.options.compareAndUpdate(plan);
  }});
 const user={uid:'actor',getIdToken:async()=>'fictional'};
 const root={setTimeout,clearTimeout,fbAuth:{currentUser:user},fbApp:{options:{databaseURL}},fbDB:{},
  async fetch(url,r){
   trace.sent++;
   a.equal(url,serviceOrigin+'/v4/purchase/receipt/annul');
   const body=JSON.parse(r.body);
   if(typeof mode==='object')return Response.json(mode.ack,{status:mode.http});
   if(mode==='wrong-cut')body.cutId='another';
   const result=await handle({method:r.method,headers:{authorization:r.headers.Authorization}},new URL(url).pathname,body);
   trace.reply=result;
   return Response.json(result.body,{status:result.status});
  }};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/core/service-auth'),'utf8'),{window:root});
 const send=Transport.create({databaseURL,serviceOrigin}).cancellation({root,current:()=>true,actor:user,database:root.fbDB,cutId:'fixture-cut'});
 x.ports.sendIntent=async request=>{trace.intent=structuredClone(request);try{return await send(request)}catch(e){trace.error=e.code;throw e}};
 const ui=createUI(x),v=await ui.open();ui.fill(v,{kind});
 if(mode==='origin')delete tree.sv_purchase_receipt_origins.v1[tree.sisventas.ordenes.order.recepciones[0].id];
 if(mode==='physical')delete tree.sisventas.inventario_operativo.product.operaciones[tree.sisventas.ordenes.order.recepciones[0].id];
 if(mode==='projection')tree.sv_commercial_pages_config.ready=false;
 if(mode==='lost')x.lostAck();
 const before=structuredClone(tree);
 await ui.c.submitCancellationDeclaration();
 return {x,ui,v,trace,before};
}
for(const mode of ['origin','projection','physical'])test('Joint → transporte → Session → UI conserva revisión '+mode,async()=>{
 const {x,ui,v,trace,before}=await setup(mode);
 a.deepEqual(trace.reply,{status:409,body:review});a.equal(trace.error,code);
 a.match(v.status.textContent,/Revisá el ingreso/);a.match(v.status.textContent,/costos de cada renglón/);
 a.match(v.status.textContent,/Verificar anulación/);a.equal(v.submit.disabled,true);a.equal(v.verify.hidden,false);
 a.equal(x.cache.size,1);a.equal(ui.c.closes,0);a.equal(trace.applies,0);
 await ui.c.submitCancellationDeclaration();await ui.c.verifyOrderCancellation();
 a.equal(trace.sent,1);a.equal(x.cache.size,1);a.deepEqual(x.tree,before);
});
for(const mode of ['lost','late-review'])test('tras despacho conserva unknown '+mode,async()=>{
 const {x,ui,v,trace}=await setup(mode);
 a.deepEqual(trace.reply,{status:503,body:{action,operationId,status:'unknown'}});
 a.doesNotMatch(v.status.textContent,/Revisá el ingreso/);a.match(v.status.textContent,/Verificar anulación/);
 a.equal(v.submit.disabled,true);a.equal(x.cache.size,1);a.equal(trace.applies,1);
 await ui.c.verifyOrderCancellation();a.equal(trace.sent,1);
 a.equal(x.cache.size,mode==='lost'?0:1);a.equal(x.f.writes,mode==='lost'?2:1);
});
for(const mode of ['conflict','wrong-cut'])test('rechazo definitivo conserva conflicto '+mode,async()=>{
 const {x,v,trace,before}=await setup(mode);
 a.deepEqual(trace.reply,{status:409,body:{action,operationId,status:'rejected'}});
 a.equal(trace.error,'SV_OC_RECEIPT_CONFLICT');a.equal(x.cache.size,0);a.equal(v.submit.disabled,false);
 a.equal(trace.applies,mode==='conflict'?1:0);a.deepEqual(x.tree,before);
});
test('devolución no recibe el diagnóstico de reversión de costos',async()=>{
 const {x,v,trace}=await setup('origin','supplier-return');
 a.equal(trace.reply.body.status,'rejected');a.equal(x.cache.size,0);
 a.doesNotMatch(v.status.textContent,/costos|renglón/);a.equal(trace.applies,0);
});

test('Intent normaliza marca física perdida a revisión 409 sin alterar el error del modelo',async()=>{
 const {x,trace}=await setup('physical');
 const intent=require('../cotizador/purchase-receipt-annul-intent-v4').create({readFresh:x.read,now:()=>300,
  authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}})});
 await a.rejects(intent.prepare(trace.intent),e=>e.code==='SV_PURCHASE_ANNUL_REVIEW'&&e.statusCode===409&&e.cause?.code===e.code);
 a.equal(trace.applies,0);
});
for(const [label,http,fields] of [
 ['otro ID',409,{operationId:'ajeno'}],['otra operación',409,{action:'confirm'}],
 ['respuesta tardía',503,{}],['estado de autenticación incompatible',401,{}],['estado incierto',409,{status:'unknown'}],
 ['código distinto',409,{code:'SV_PURCHASE_ANNUL_REVIEW'}],['mezcla de acuses',409,{committed:true}]
])test('acuse ambiguo conserva intención y no anuncia revisión específica: '+label,async()=>{
 const {x,v,trace,ui,before}=await setup({http,ack:{...review,...fields}});
 a.equal(v.submit.disabled,true);a.equal(v.verify.hidden,false);a.equal(x.cache.size,1);
 a.match(v.status.textContent,/Verificar anulación/);a.doesNotMatch(v.status.textContent,/Revisá el ingreso/);
 await ui.c.verifyOrderCancellation();a.equal(trace.sent,1);a.equal(trace.applies,0);
 a.equal(x.cache.size,1);a.deepEqual(x.tree,before);
});
