'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {lab,path,sku,mirror,get,set,Lists,Op}=require('./helpers/qa-ot-screen.cjs');
for(const [initial,qty] of [[5,1],[null,1],[0,1],[2,3]])test('ida y vuelta real '+initial+' entrega '+qty,async t=>{
 const f=await lab(initial),before=structuredClone(f.db),general=initial??0;
 let sent;
 try{sent=await f.save('send',{entregas:[{index:0,qty}]});}
 catch(e){a.deepEqual(f.db,before);a.deepEqual(f.writes,[]);t.diagnostic(JSON.stringify({initial,qty,error:e.code,writes:0,unchanged:true}));throw e;}
 a.equal(sent.confirmed,true);
 const receipt=sent.ot.remitosEntrega.send,net=Math.min(general,qty),adj=qty-net;
 a.equal(receipt.items[0].cantidad,qty);
 for(const p of [sku,mirror])a.equal(get(f.db,p).general,general-net);
 if(adj){
  a.equal(sent.ot.stockTransition.groups[0].stock.regularized,adj);
  a.deepEqual(receipt.ajustesStock,[{productoKey:'p',disponible:general,regularizado:adj,entregado:qty,saldo:0,sinRegistro:initial===null}]);
 }
 const result=await f.save('undo',{undoDelivery:'send'}),audit=result.ot.audit.at(-1);
 a.equal(result.confirmed,true);a.deepEqual(audit.remito,receipt);
 a.deepEqual([audit.reintegro,audit.ajusteAnulado],[net,adj]);
 a.equal(result.ot.materiales[0].entregada,0);a.equal(result.ot.materiales[0].costoUnitarioCompra,10);
 for(const p of [sku,mirror])a.equal(get(f.db,p).general,general);
 for(const k of ['ventas','pagos'])a.deepEqual(f.db.sisventas[k],before.sisventas[k]);
 const done=structuredClone(f.db);
 await a.rejects(f.save('again',{undoDelivery:'send'}));a.deepEqual(f.db,done);a.deepEqual(f.writes,['send','undo']);
});
for(const race of [true,false])test(race?'cambio concurrente en decisión RAM':'puntero desplazado antes de deshacer',async()=>{
 const f=await lab(5);await f.save('send',{entregas:[{index:0,qty:3}]});
 let expected;
 const change=()=>{
  const next={...get(f.db,sku),general:4,stockFlowRevision:3,_svReadRevision:3,_svReadOperation:'otra',stockTransition:{operationId:'otra',otKey:'otra',group:0}};
  set(f.db,sku,next);set(f.db,mirror,Op.summary('inventario_operativo',next));expected=structuredClone(f.db);
 };
 if(race)f.interleave=change;else change();
 await a.rejects(f.save('undo',{undoDelivery:'send'}));
 a.ok(expected);a.deepEqual(f.db,expected);a.deepEqual(f.writes,['send']);
});

const other=sku.slice(0,-1)+'q',otherMirror=mirror.slice(0,-1)+'q';
const list='sisventas/listados_resumen/ordenes_trabajo/ot';
function decimalLab(q){
 return lab(0.3,db=>{
  const ot=get(db,path);
  ot.materiales=[['p',0.3,12.45],['q',0.75,7.25]].map(([productoKey,vendida,costoUnitarioCompra])=>{
   set(db,'sisventas/productos/'+productoKey,{service:false,unidad:'Metro'});
   return {productoKey,vendida,unidad:'Metro',entregada:0,instalada:0,costoUnitarioCompra,punit:20};
  });
  set(db,path,ot);set(db,list,Lists.summary('ordenes_trabajo',ot));
  if(q!==null){
   const stock={...get(db,sku),general:q,stockFlowRevision:7,_svReadRevision:8,costoReferenciaStock:{unit:7.25,order:'oc'}};
   set(db,other,stock);set(db,otherMirror,Op.summary('inventario_operativo',stock));
  }
 });
}
const both={entregas:[{index:1,qty:0.75},{index:0,qty:0.3}]};
for(const [q,missing] of [[0.6,0.15],[0,0.75],[null,0.75],[0.75,0]])test('decimal dos SKU, saldo q '+q,async t=>{
 const f=await decimalLab(q),prior=structuredClone(f.db);
 const {confirmed,ot}=await f.save('dos',both);
 a.equal(confirmed,true);a.deepEqual(f.writes,['dos']);
 a.deepEqual(get(f.db,list),Lists.summary('ordenes_trabajo',get(f.db,path)));
 a.equal(ot.stockFlowRevision,2);
 const receipt=ot.remitosEntrega.dos;
 a.deepEqual(Object.keys(ot.remitosEntrega),['dos']);
 a.equal(receipt.items.length,2);
 a.deepEqual(Object.fromEntries(receipt.items.map(i=>[i.productoKey,i.cantidad])),{p:0.3,q:0.75});
 a.deepEqual(receipt.ajustesStock??[],missing?[{productoKey:'q',disponible:q??0,entregado:0.75,regularizado:missing,saldo:0,sinRegistro:q===null}]:[]);
 for(const [id,p,m,revision,qty,adj] of [['p',sku,mirror,2,0.3,0],['q',other,otherMirror,q===null?1:8,0.75,missing]]){
  const stock=get(f.db,p),group=ot.stockTransition.groups.find(g=>g.productKey===id);
  a.deepEqual([stock.general,stock.stockFlowRevision,stock._svReadOperation],[0,revision,'dos']);
  a.equal(stock.stockTransition.group,group.index);a.equal(stock.stockTransition.operationId,'dos');
  a.equal(group.total/group.denominator,qty);a.equal((group.stock.regularized??0)/group.denominator,adj);
  a.equal(group.stock.beforeGeneral+(group.stock.regularized??0),group.total+group.stock.afterGeneral);
  a.deepEqual(get(f.db,m),Op.summary('inventario_operativo',stock));
  a.deepEqual(stock.costoReferenciaStock,get(prior,p)?.costoReferenciaStock);
  a.equal(stock.enCompra,get(prior,p)?.enCompra);
 }
 for(const [i,row] of ot.materiales.entries()){
  const old=get(prior,path).materiales[i];
  a.deepEqual([row.entregada,row.punit,row.costoUnitarioCompra],[old.vendida,old.punit,old.costoUnitarioCompra]);
 }
 for(const key of ['ventas','pagos','productos'])a.deepEqual(f.db.sisventas[key],prior.sisventas[key]);
 const after=structuredClone(f.db);
 await a.rejects(f.save('again',both));a.deepEqual(f.db,after);
 await a.rejects(f.save('wrong',{undoDelivery:'otro'}));a.deepEqual(f.db,after);
 const result=await f.save('undo',{undoDelivery:'dos'});
 a.equal(result.confirmed,true);
 for(const [p,m] of [[sku,mirror],[other,otherMirror]]){
  const row=get(f.db,p);
  a.equal(row.general,get(prior,p)?.general??0);
  a.deepEqual(row.costoReferenciaStock,get(prior,p)?.costoReferenciaStock);
  a.deepEqual(get(f.db,m),Op.summary('inventario_operativo',row));
 }
 for(const k of ['ventas','pagos','productos'])a.deepEqual(f.db.sisventas[k],prior.sisventas[k]);
 const done=structuredClone(f.db);
 await a.rejects(f.save('againUndo',{undoDelivery:'dos'}));
 a.deepEqual(f.db,done);a.deepEqual(f.writes,['dos','undo']);
 t.diagnostic(JSON.stringify({q,missing,stock:[get(f.db,sku).general,get(f.db,other).general],writes:f.writes.length}));
});
for(const race of [false,true])test('decimal sin pérdida parcial por '+(race?'carrera':'espejo incompleto'),async()=>{
 const f=await decimalLab(0.6);
 let expected;
 if(race)f.interleave=()=>{
  const next={...get(f.db,other),general:0.5,stockFlowRevision:8,_svReadRevision:9,_svReadOperation:'otro'};
  set(f.db,other,next);set(f.db,otherMirror,Op.summary('inventario_operativo',next));expected=structuredClone(f.db);
 };
 else {set(f.db,otherMirror,null);expected=structuredClone(f.db);}
 await a.rejects(f.save('dos',both));
 a.ok(expected);a.deepEqual(f.db,expected);a.deepEqual(f.writes,[]);
});
test('decimal deshacer una línea reintegra 0.60 y anula 0.15',async()=>{
 const f=await decimalLab(0.6),before=structuredClone(f.db);
 const sent=await f.save('one',{entregas:[{index:1,qty:0.75}]});
 a.equal(get(f.db,other).general,0);
 const back=await f.save('undo',{undoDelivery:'one'}),audit=back.ot.audit.at(-1);
 a.equal(back.confirmed,true);
 a.deepEqual([audit.reintegro,audit.ajusteAnulado],[0.6,0.15]);
 a.deepEqual(audit.remito,sent.ot.remitosEntrega.one);
 a.deepEqual(get(f.db,sku),get(before,sku));a.deepEqual(get(f.db,mirror),get(before,mirror));
 a.equal(get(f.db,other).general,0.6);
 a.deepEqual(get(f.db,otherMirror),Op.summary('inventario_operativo',get(f.db,other)));
 a.deepEqual(get(f.db,other).costoReferenciaStock,get(before,other).costoReferenciaStock);
 a.deepEqual(f.writes,['one','undo']);
});

async function screen(initial,qty){
 const f=await lab(initial),notes=[],ot={...structuredClone(get(f.db,path)),fbKey:'ot'};
 const ids=['send','next','third'],session=f.session(()=>ids.shift());
 const win={otActualId:'ot',otData:[ot],currentRole:'admin',currentUserUid:'actor',currentUser:'QA',fbDB:{},fbAuth:{currentUser:{uid:'actor'}},
  PERMISOS_ROLES:{admin:{indiceRevision:1}},location:{hash:'#ordentrabajo'},scrollTo(){},notify:x=>notes.push(x),svConfirm:async()=>true,
  tienePermiso:k=>['ot.entregarMateriales','ot.rendirMateriales'].includes(k),SVCommercialMoney:require('../js/core/commercial-money.v1'),
  SVStockCleanOTPatch:require('../js/core/stock-clean-ot-patch.v1'),SVOTDeliverySelection:{choose:async({rows})=>require('../js/modules/ot-delivery-selection.v1').selected(rows,{0:String(qty)})},
  SVOTLifecycle:{...session,route:()=> 'direct',canUndoDelivery:()=>true,
    prepare:async(...args)=>{const handle=await session.prepare(...args);f.prepared?.();return handle;}}};
 const document={body:{},documentElement:{},getElementById:()=>null};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/modules/ot-material-custody'),'utf8'),{window:win,document,requestAnimationFrame:fn=>fn()});
 return {f,win,notes,ot};
}
for(const [initial,qty] of [[5,1],[0,1],[null,1],[2,3]])test('UI entrega doble clic y reversión neta '+initial,async()=>{
 const {f,win,notes,ot}=await screen(initial,qty);
 await Promise.all([win.otCustodiaEntregar(0),win.otCustodiaEntregar(0)]);
 a.deepEqual(f.writes,['send'],notes.join(' '));
 a.equal(ot.materiales[0].entregada,qty);
 a.equal(get(f.db,sku).general,Math.max(0,(initial??0)-qty));
 await win.otCustodiaDeshacerEntrega(0,'send','ot');
 a.deepEqual(f.writes,['send','next'],notes.join(' '));a.equal(ot.materiales[0].entregada,0);
 for(const p of [sku,mirror])a.equal(get(f.db,p).general,initial??0);
 a.equal(ot.audit.at(-1).reintegro,Math.min(initial??0,qty));a.equal(ot.audit.at(-1).ajusteAnulado,qty-Math.min(initial??0,qty));
});
test('UI instalación después de regularizar no descuenta de nuevo',async()=>{
 const {f,win,notes,ot}=await screen(2,3);await win.otCustodiaEntregar(0);
 const stocks=structuredClone([get(f.db,sku),get(f.db,mirror)]);
 await win.otCustodiaTodoInstalado();
 a.deepEqual(f.writes,['send','next'],notes.join(' '));a.equal(ot.materiales[0].instalada,3);
 a.deepEqual([get(f.db,sku),get(f.db,mirror)],stocks);
 await win.otCustodiaDeshacerEntrega(0,'send','ot');a.equal(f.writes.length,2);
});
test('UI navegar fuera durante preparación cancela la entrega',async()=>{
 const {f,win}=await screen(0,1);f.prepared=()=>win.location.hash='#clientes';
 await win.otCustodiaEntregar(0);a.deepEqual(f.writes,[]);
});
test('UI recuperación de entrega sin segundo envío al perder el acuse',async()=>{
 const {f,win,notes,ot}=await screen(2,3);f.loseAck=true;
 await win.otCustodiaEntregar(0);
 a.deepEqual(f.writes,['send'],notes.join(' '));a.equal(ot.materiales[0].entregada,3,notes.join(' '));
 a.equal(f.storage.size,0);a.equal(get(f.db,sku).general,0);
});
test('UI salir durante confirmación individual no instala en la vista nueva',async()=>{
 const {f,win}=await screen(2,3);await win.otCustodiaEntregar(0);
 win.svConfirm=async()=>{win.location.hash='#clientes';return true;};
 await win.otCustodiaInstalarItem(0);a.deepEqual(f.writes,['send']);
});
test('UI al volver con acuse perdido al deshacer sólo reintegra dos',async()=>{
 const {f,win,ot,notes}=await screen(2,3);await win.otCustodiaEntregar(0);f.loseAck=true;
 await win.otCustodiaDeshacerEntrega(0,'send','ot');
 a.deepEqual(f.writes,['send','next']);a.equal(ot.materiales[0].entregada,0,notes.join(' '));
 a.equal(get(f.db,sku).general,2);a.equal(f.storage.size,0);
});
test('UI acuse perdido al instalar conserva saldo y reconcilia sólo la rendición',async()=>{
 const {f,win,ot,notes}=await screen(2,3);await win.otCustodiaEntregar(0);f.loseAck=true;
 await win.otCustodiaTodoInstalado();
 a.deepEqual(f.writes,['send','next']);a.equal(ot.materiales[0].instalada,3,notes.join(' '));
 a.equal(get(f.db,sku).general,0);a.equal(f.storage.size,0);
});
test('UI sin evidencia concluyente mantiene pendiente, cero reenvíos, ningún éxito',async()=>{
 const {f,win,ot,notes}=await screen(2,3);f.loseAck=true;
 f.onLoss=()=>set(f.db,sku+'/stockTransition',null);
 await win.otCustodiaEntregar(0);await win.otCustodiaEntregar(0);
 a.deepEqual(f.writes,['send']);a.equal(ot.materiales[0].entregada,0);a.equal(f.storage.size,1);
 a.equal(get(f.db,sku).general,0);a.equal(notes.some(x=>x.includes('✓')),false);
});
test('UI cambio de sesión tras el envío conserva intento sin volcar respuesta al nuevo operador',async()=>{
 const {f,win,ot,notes}=await screen(2,3);f.loseAck=true;
 f.onLoss=()=>{win.currentUserUid='siguiente';win.fbAuth.currentUser={uid:'siguiente'};};
 await win.otCustodiaEntregar(0);
 a.deepEqual(f.writes,['send']);a.equal(ot.materiales[0].entregada,0);a.equal(f.storage.size,1);a.deepEqual(notes,[]);
});
test('UI rendición confirmada tarde no notifica en otra pantalla',async()=>{
 const {f,win,notes}=await screen(2,3);await win.otCustodiaEntregar(0);notes.length=0;
 f.interleave=()=>{win.location.hash='#clientes';};
 await win.otCustodiaTodoInstalado();
 a.deepEqual(f.writes,['send','next']);a.deepEqual(notes,[]);
});
test('UI no guarda si el campo del selector contradice la cantidad del comando',async()=>{
 const {win,f}=await screen(2,3),before=structuredClone(f.db);
 win.SVOTDeliverySelection.choose=async()=>[{index:0,cantidad:3,qty:2}];
 await win.otCustodiaEntregar(0);
 a.deepEqual(f.db,before);a.deepEqual(f.writes,[]);a.equal(f.storage.size,0);
});
