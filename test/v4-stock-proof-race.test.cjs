'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/ot-material-state-fixture.cjs');
const {createOTLifecycle}=require('../cotizador/ot-lifecycle');
const {digest}=require('../cotizador/labor-guard');
const Recovery=require('../js/core/labor-write-recovery');
const Client=require('../js/modules/ot-lifecycle');
function operator(f,api,key,uid){
 const identity={uid,claims:{uid}},storage=new Map(),sent=[],lookups=[];
 const root={currentUserUid:uid,fbAuth:{currentUser:{uid}},currentRole:'admin',PERMISOS_ROLES:f.state.sv_permisos,
  document:new EventTarget(),CustomEvent,crypto:require('node:crypto').webcrypto,
  sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  fbDB:{app:{options:{databaseURL:'https://fixture.invalid'}}},fbRef:(_,p)=>p,fbGet:async p=>({val:()=>f.get(p)}),
  SVLaborWrites:{hash:digest},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},
  async fetch(url,request){
   if(request.method==='GET')return Response.json(await api.available(identity,{kind:'delivery',otKey:key}));
   const body=JSON.parse(request.body);
   if(url.endsWith('/laboral/operacion')){lookups.push(body);return Response.json(await f.gateway.resolve(identity,body));}
   a.ok(url.endsWith('/ot/ciclo'));sent.push(body);
   try{return Response.json(await api.execute(identity,body));}
   catch(error){if(!error.statusCode)throw error;return Response.json({ok:false,code:error.code,mensaje:error.message,svLaborAttempted:error.svLaborAttempted},{status:error.statusCode});}
  }};
 const recovery=root.SVLaborWriteRecovery=Recovery.create(root),client=Client.create(root);
 async function prepare(){
  const ot={...f.get('sisventas/ordenes_trabajo/'+key),fbKey:key},deliveryTicket=Symbol(),kind='delivery';
  const prepared=await client.prepare(ot,{kind,deliveryTicket,stockIndexes:[0]});a.equal(prepared.stockChecked,true);
  return ()=>client.save(ot,{entregas:[{index:0,cantidad:1}]},{kind,prepared,deliveryTicket,action:'Entrega'});
 }
 return {identity,key,root,prepare,sent,recovery,lookups};
}
async function start(){
 const f=await fixture();f.state.sv_labor_config.otDeliveryStockVersion=1;
 f.state.sv_chat_roles.v=structuredClone(f.state.sv_chat_roles.u);
 f.state.sisventas.inventario_operativo.p={general:1,reservado:0,consumido:0,asignaciones:{s:{reservado:0,consumido:0}},_svReadRevision:1};
 const api=createOTLifecycle({db:{ref:path=>({get:async()=>({val:()=>f.get(path)})})},
  store:f.store,guard:f.guard,commercialPages:true,enabled:true,requireDeliveryStockProof:true});
 return {f,api,operators:[operator(f,api,'ot','u'),operator(f,api,'other','v')]};
}
const stock='sisventas/inventario_operativo/p';
for(const first of [0,1])test('última unidad · gana '+first+' · acuse perdido, conflicto y decisión nueva',async()=>{
 const {f,operators}=await start(),win=operators[first],lose=operators[1-first];
 const finance=()=>['ventas','pagos','comisiones'].map(k=>f.get('sisventas/'+k)),before=finance();
 const save=await win.prepare(),stale=await lose.prepare();
 f.loseAck();
 let unblock;const pending=new Promise(r=>{unblock=r;});
 win.root.document.addEventListener('sisventas:labor-write-recovery',e=>{if(e.detail?.status==='unknown')unblock();});
 const running=save();await Promise.race([pending,running.then(()=>a.fail('Falta acuse incierto'))]);
 a.equal(f.commits.length,1);a.equal(f.get(stock).general,0);a.equal(f.get(stock).reservado,1);
 const once=structuredClone(f.state.sisventas);
 await a.rejects(stale(),{code:'SV_OT_DELIVERY_CONFLICT',svLaborAttempted:false});
 a.equal(lose.recovery.state(),null);a.equal(f.commits.length,1);
 a.equal((await win.recovery.check()).status,'confirmed');
 const result=await running;a.equal(result.confirmed,true);a.equal(result.ot.materiales[0].entregada,1);
 a.deepEqual(win.lookups,[{id:win.sent[0].id,digest:digest(win.sent[0])}]);
 await a.rejects(save());await a.rejects(stale());
 a.equal(win.sent.length,1);a.equal(lose.sent.length,1);a.deepEqual(f.state.sisventas,once);
 const fresh=await lose.prepare();a.equal((await fresh()).confirmed,true);a.equal(lose.sent.length,2);
 const inv=f.get(stock);a.equal(inv.general,0);a.equal(inv.reservado,2);
 a.deepEqual(Object.keys(inv.regularizacionesOT),[lose.sent[1].id]);
 a.equal(inv.regularizacionesOT[lose.sent[1].id].r0.regularization,1);
 for(const row of operators)a.equal(Object.keys(f.get('sisventas/ordenes_trabajo/'+row.key).remitosEntrega).length,1);
 a.deepEqual(finance(),before);a.equal(f.commits.length,2);
});
test('entrega con faltante, rendición parcial, devolución recibida y cierre conservan una sola regularización',async()=>{
 const f=await fixture({singleOT:true}),path='sisventas/ordenes_trabajo/ot',ot=f.get(path);
 f.state.sv_labor_config.otDeliveryStockVersion=1;
 ot.estado='en_progreso';ot.materiales[0].vendida=2;
 ot.checks={preparacion:Array(5).fill(true),instalacion:Array(3).fill(true),verificacion:Array(6).fill(true)};
 ot.firmada=true;ot.firmaClienteUrl='https://fixture.invalid/firma';f.setOT(ot);
 f.state.sisventas.inventario_operativo.p={general:1,reservado:0,consumido:0,asignaciones:{s:{reservado:0,consumido:0}},_svReadRevision:1};
 const before=structuredClone(f.state.sisventas);
 const api=createOTLifecycle({db:{ref:p=>({get:async()=>({val:()=>f.get(p)})})},store:f.store,guard:f.guard,
  commercialPages:true,enabled:true,requireDeliveryStockProof:true});
 const body=f.body(),info=await api.available(f.identity,{kind:'delivery',otKey:'ot'});body.stockProof={0:info.stockProof[0]};
 await api.execute(f.identity,body);
 const adjustment=f.get(stock+'/regularizacionesOT'),remitos=f.get(path+'/remitosEntrega');
 a.equal(adjustment[body.id].r0.regularization,1);a.equal(f.get(stock+'/general'),0);
 const rows=f.get(path+'/materiales');Object.assign(rows[0],{instalada:1,devueltaPendiente:1,enTecnico:0,custodiaClasificada:true});
 const install=f.body('custody',{materiales:rows,custodiaIniciada:true,custodiaRendida:true});
 await api.execute(f.identity,install);a.equal(f.get(stock+'/general'),0);a.equal(f.get(stock+'/consumido'),1);
 const pending=f.get(path+'/materiales');Object.assign(pending[0],{devuelta:1,devueltaPendiente:0});
 const returned=f.body('return',{materiales:pending});f.loseAck();
 await a.rejects(api.execute(f.identity,returned),/ACK_LOST/);
 const snapshot=f.get(stock);
 a.equal((await f.gateway.resolve(f.identity,{id:returned.id,digest:digest(returned)})).status,'confirmed');
 a.equal(snapshot.general,1);a.equal(snapshot.reservado,0);a.equal(snapshot.consumido,1);
 a.deepEqual(snapshot.regularizacionesOT,adjustment);a.equal(f.get(path+'/materiales/0/devuelta'),1);
 const close=f.body('close',{conformidadCliente:'conforme',nombreConformidad:'Ficticio',observacionesCierre:''});
 await api.execute(f.identity,close);a.equal(f.get(path+'/estado'),'completada');
 a.deepEqual(f.get(stock),snapshot);a.deepEqual(f.get(path+'/remitosEntrega'),remitos);
 a.equal(f.get(path+'/firmaClienteUrl'),ot.firmaClienteUrl);a.equal(f.commits.length,4);
 for(const key of ['pagos','comisiones'])a.deepEqual(f.state.sisventas[key],before[key]);
 a.deepEqual(f.get('sisventas/ventas/s/items'),before.ventas.s.items);
});
