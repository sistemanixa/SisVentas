'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/modules/ot-material-custody.js','utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
function fixture(options={}){
 const original={fbKey:'ot-fiction',id:'OT-FICTICIA',tecnico:'Técnico ficticio',estado:'pendiente',ventaFbKey:'sale',cliente:'Cliente ficticio',materiales:[{cod:'FIC-A',desc:'Equipo ficticio',vendida:3,entregada:1,instalada:1,custodiaActiva:true}],...options.ot};
 let remote=clone(original),writes=0,stock=0,ids=0,notes=[],confirmed=0;
 const w={otData:[original],otActualId:original.fbKey,prodData:{},currentUser:'Administración ficticia',currentUserUid:'fiction',currentRole:'admin',fbAuth:{currentUser:{uid:'fiction'}},fbDB:{},fbRef:(_,p)=>{assert.equal(p,'sisventas/ordenes_trabajo/ot-fiction');return p;},crypto:{randomUUID:()=> 'doc-'+(++ids)},tienePermiso:()=>true,notify:m=>notes.push(m),svConfirm:async()=>{confirmed++;if(options.confirm)return options.confirm(w);return true;},SisVentasCompras:{syncOTConsumption:()=>{stock++;throw Error('No se debe llamar a stock');}},scrollTo:()=>{}};
 const select=require('../js/modules/ot-delivery-selection.v1').selected;
 w.SVOTDeliverySelection={choose:async({rows})=>await w.svConfirm()?select(rows,Object.fromEntries(rows.map(row=>[row.index,row.pending]))):null};
 // Real server delivery model; only transport/storage/auth are fictional.
 w.SVCommercialMoney=require('../js/core/commercial-money.v1');
 const Delivery=require('../cotizador/ot-delivery-model');let hookUsed=false,uncertain=false,operation=0;
 let inventory={};
 function identify(record){for(const [index,row]of record.materiales.entries()){row.entregada??=0;row.devuelta??=0;row.instalada??=0;row.productoKey=row.productoKey||'product_'+String(row.cod||index).replace(/[^a-zA-Z0-9_-]/g,'_');if(Number(row.instalada||0)>0&&!row.stockRegistro){row.stockRegistro='a'.repeat(64);row.stockRevision=1;}if(!inventory[row.productoKey])inventory[row.productoKey]={general:10,reservado:0,consumido:Number(row.instalada||0),asignaciones:{sale:{reservado:0,consumido:Number(row.instalada||0),liberado:0}},rendicionesOT:row.stockRegistro?{[row.stockRegistro]:{ot:'ot-fiction',venta:'sale',revision:1,instalada:row.instalada,deReserva:0,deGeneral:row.instalada,enReserva:0}}:{}};}}
 identify(original);remote=clone(original);
 w.SVGuardedWrites={restTransaction:()=>assert.fail('No OT-only transaction')};w.SVRecordListWrites={transaction:()=>assert.fail('No OT-only transaction')};
 w.SVOTLifecycle={prepare:async()=>({atomicStock:options.atomicStock!==false}),save:async(before,draft,optionsSave)=>{
  assert.equal(optionsSave.kind,'delivery');const uid=w.currentUserUid,role=w.currentRole;
  if(!hookUsed&&options.beforeCommit){hookUsed=true;await options.beforeCommit(w,remote);}
  if(uid!==w.currentUserUid||role!==w.currentRole||!w.tienePermiso('ot.entregarMateriales'))throw Error('La sesión o los permisos cambiaron');
  if(uncertain){uncertain=false;return{confirmed:true,ot:clone(remote)};}
  if(options.failBefore)throw Error('Sin conexión');
  const id='fixture-delivery-'+(++operation),command={id,ts:Date.now(),usuario:w.currentUser,uid,onlyAdditional:['completada','con_observaciones'].includes(remote.estado)};
  w.SVOTDeliveryReceipt.prepare(remote,before,command); // unchanged conflict checks
  identify(remote);const catalog=Object.fromEntries(remote.materiales.map(m=>[m.productoKey,{nombre:m.desc,unidad:'unidades'}]));
  const result=Delivery.plan({ot:remote,otKey:remote.fbKey,items:draft.entregas.map(e=>({index:e.index,qty:e.cantidad})),others:{[remote.fbKey]:clone(remote)},inventory,catalog,actor:{uid,role,name:w.currentUser},operationId:id,at:Date.now(),atomicStock:true});
  remote=clone(result.ot);inventory=result.inventory;writes++;
  if(options.lostResponse){uncertain=true;throw Error('Respuesta perdida');}
  return{confirmed:true,ot:clone(remote)};
 }};
 const nodes={};const context={window:w,document:{getElementById:id=>nodes[id]||null,documentElement:{},body:{}},requestAnimationFrame:()=>{}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),context);vm.runInContext(source,context);
 return {w,original,nodes,remote:()=>remote,writes:()=>writes,stock:()=>stock,notes,confirmed:()=>confirmed,replaceRemote:v=>remote=clone(v)};
}
test('entrega incremental y remito en una sola escritura, sin finanzas ni stock',async()=>{const f=fixture();await f.w.otCustodiaEntregar();const d=Object.values(f.remote().remitosEntrega);assert.equal(f.writes(),1);assert.equal(f.stock(),0);assert.equal(d.length,1);assert.equal(d[0].items[0].cantidad,2);assert.equal(f.original.materiales[0].entregada,3);assert.equal(f.original.materiales[0].instalada,1);assert.deepEqual(Object.keys(d[0].items[0]).sort(),['adicional','cantidad','codigo','descripcion','index','productoKey','unidad','ventaFbKey']);});

for(const role of ['admin','administrativo'])test('entrega autorizada de '+role+' conserva instalado y no mueve stock',async()=>{const f=fixture();f.w.currentRole=role;f.w.tienePermiso=p=>p==='ot.entregarMateriales';await f.w.otCustodiaEntregar();assert.equal(f.writes(),1);assert.equal(f.stock(),0);assert.equal(f.remote().materiales[0].instalada,1);assert.equal(Object.keys(f.remote().remitosEntrega).length,1);});
for(const role of ['admin','administrativo','tecnico'])test(role+' sin permiso de entrega no confirma ni guarda',async()=>{const f=fixture();f.w.currentRole=role;f.w.tienePermiso=()=>false;await f.w.otCustodiaEntregar();assert.equal(f.confirmed(),0);assert.equal(f.writes(),0);assert.equal(f.stock(),0);});
test('doble clic durante confirmación no abre dos operaciones',async()=>{let resume;const gate=new Promise(r=>resume=r),f=fixture({confirm:async()=>{await gate;return true;}});const first=f.w.otCustodiaEntregar();await f.w.otCustodiaEntregar();assert.equal(f.confirmed(),1);resume();await first;assert.equal(f.writes(),1);await f.w.otCustodiaEntregar();assert.equal(f.writes(),1);});
test('cancelar no genera documento ni cambia materiales',async()=>{const f=fixture({confirm:async()=>false}),before=clone(f.original);await f.w.otCustodiaEntregar();assert.deepEqual(f.original,before);assert.equal(f.writes(),0);});
test('falla antes de guardar conserva exactamente la copia local',async()=>{const f=fixture({failBefore:true}),before=clone(f.original);await f.w.otCustodiaEntregar();assert.deepEqual(f.original,before);assert.equal(f.writes(),0);assert.match(f.notes.at(-1),/No se pudo confirmar/);});
test('respuesta perdida seguida de reintento no duplica entrega ni remito',async()=>{const f=fixture({lostResponse:true});await f.w.otCustodiaEntregar();await f.w.otCustodiaEntregar();assert.equal(f.writes(),1);assert.equal(Object.keys(f.remote().remitosEntrega).length,1);assert.equal(f.stock(),0);Object.assign(f.original,clone(f.remote()));await f.w.otCustodiaEntregar();assert.equal(f.writes(),1);});
test('dos sesiones con la misma base: la segunda no puede volver a entregar',()=>{const f=fixture(),b=clone(f.original),api=f.w.SVOTDeliveryReceipt;const one=api.prepare(b,b,{id:'one',ts:1,usuario:'Ficticio',uid:'fiction'});assert.throws(()=>api.prepare(one,b,{id:'two',ts:2,usuario:'Ficticio',uid:'fiction'}),/cambiaron/);assert.equal(Object.keys(one.remitosEntrega).length,1);});
test('reintento del mismo identificador conserva el primer documento',()=>{const f=fixture(),b=clone(f.original),c={id:'one',ts:1,usuario:'Ficticio',uid:'fiction'},api=f.w.SVOTDeliveryReceipt;const first=api.prepare(b,b,c),again=api.prepare(first,b,c);assert.equal(JSON.stringify(first),JSON.stringify(again));});
test('adicional posterior produce otro remito, sin repetir materiales anteriores',async()=>{const f=fixture();await f.w.otCustodiaEntregar();f.original.materiales.push({cod:'FIC-B',desc:'Adicional ficticio',vendida:1,adicionalOT:true});f.replaceRemote(f.original);await f.w.otCustodiaEntregar();const docs=Object.values(f.remote().remitosEntrega);assert.equal(docs.length,2);assert.equal(docs[1].items.length,1);assert.equal(docs[1].items[0].codigo,'FIC-B');assert.equal(docs[1].items[0].adicional,true);assert.equal(f.stock(),0);});
test('preserva notas, firma y auditoría concurrentes que no cambian la entrega',async()=>{const f=fixture({beforeCommit:async(w,r)=>{r.notasTecnico={a:'Nota ficticia'};r.firmaCliente='firma ficticia';r.audit=[{accion:'Nota previa'}];}});await f.w.otCustodiaEntregar();assert.equal(f.remote().notasTecnico.a,'Nota ficticia');assert.equal(f.remote().firmaCliente,'firma ficticia');assert.equal(f.remote().audit.length,2);});
for(const field of ['tecnico','materiales'])test('cambio concurrente de '+field+' bloquea sin sobrescribir',async()=>{const f=fixture({beforeCommit:async(w,r)=>{if(field==='tecnico')r.tecnico='Otro ficticio';else r.materiales[0].vendida=4;}});await f.w.otCustodiaEntregar();assert.equal(f.writes(),0);assert.match(f.notes.at(-1),/cambiaron/);});
test('revocar permiso durante confirmación impide guardar',async()=>{const f=fixture({confirm:async w=>{w.tienePermiso=()=>false;return true;}});await f.w.otCustodiaEntregar();assert.equal(f.writes(),0);});
test('cambiar sesión durante la lectura impide guardar',async()=>{const f=fixture({beforeCommit:async w=>{w.currentUserUid='otro';}});await f.w.otCustodiaEntregar();assert.equal(f.writes(),0);});
test('Ver como no inicia la entrega',async()=>{const f=fixture();f.w._impersonacionOriginal={};await f.w.otCustodiaEntregar();assert.equal(f.confirmed(),0);assert.equal(f.writes(),0);});
test('OT cerrada original requiere activar corrección; adicional conserva el circuito autorizado',async()=>{const a=fixture({ot:{estado:'completada'}});await a.w.otCustodiaEntregar();assert.equal(a.writes(),0);const b=fixture({ot:{estado:'completada',materiales:[{cod:'FIC-B',desc:'Adicional',vendida:1,adicionalOT:true}]}});await b.w.otCustodiaEntregar();assert.equal(b.writes(),1);});
test('documento escapa HTML y no publica importes, costos ni porcentaje',()=>{const f=fixture(),doc={numero:'RE-FIC',otId:'OT-FIC',fecha:1,tecnico:'<script>mal</script>',cliente:'Cliente',entregadoPor:'Ficticio',items:[{codigo:'FIC',descripcion:'<img src=x onerror=mal>',cantidad:1,unidad:'unidades',precio:999,ganancia:100,porcentaje:5}]};const html=f.w.SVOTDeliveryReceipt.html(doc);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<img src=x/);assert.doesNotMatch(html,/999|ganancia|porcentaje/);});
test('guardado general de OT no reenvía una copia vieja del libro de remitos',()=>{const app=require('./helpers/active-app.js').readActiveApp().source;const save=app.slice(app.indexOf('function fbGuardarOT(ot)'),app.indexOf('function fbGuardarOT(ot)')+2300);assert.match(save,/'remitosEntrega'/);});


test('old server without atomic delivery capability never saves or starts browser transactions',async()=>{const f=fixture({atomicStock:false});await f.w.otCustodiaEntregar();assert.equal(f.writes(),0);assert.equal(f.stock(),0);assert.match(f.notes.at(-1),/pendiente de habilitar/);});
test('known row delivery sends only that item and preserves other pending rows',async()=>{const f=fixture({ot:{materiales:[{cod:'A',desc:'Primero',vendida:2,entregada:0,instalada:0,devuelta:0},{cod:'B',desc:'Segundo',vendida:3,entregada:0,instalada:0,devuelta:0}]}});await f.w.otCustodiaEntregar(1);assert.equal(f.writes(),1);assert.equal(f.remote().materiales[0].entregada,0);assert.equal(f.remote().materiales[1].entregada,3);assert.equal(Object.values(f.remote().remitosEntrega)[0].items.length,1);assert.equal(Object.values(f.remote().remitosEntrega)[0].items[0].index,1);});
test('delivery row action uses delivery permission independently of rendition permission',()=>{for(const role of ['admin','administrativo','tecnico']){const f=fixture();f.w.currentRole=role;f.w.tienePermiso=p=>p==='ot.entregarMateriales';f.nodes['ot-materiales']={innerHTML:''};f.w.otCustodiaRenderMateriales(f.original);assert.equal(f.nodes['ot-materiales'].innerHTML.includes('>Entregar</button>'),role!=='tecnico');}});

for(const scenario of ['confirm','cancel','revoke','direct'])test('deshacer desde la fila '+scenario,async()=>{
 const {w,original,nodes}=fixture({ot:{_svListOperation:'remito01',deshacerEntrega:{transfer:0,adjustment:34},remitosEntrega:{remito01:{id:'remito01',numero:'RE-1',items:[{index:0,cantidad:34,codigo:'FIC-A'}]}},materiales:[{cod:'FIC-A',entregada:34,vendida:34,instalada:0,custodiaActiva:true,stockRevision:1}]}});
 const requests=[],dialogs=[];
 w.svConfirm=async message=>{dialogs.push(message);if(scenario==='revoke')w.currentRole='tecnico';return scenario!=='cancel';};
 w.SVOTLifecycle.canUndoDelivery=()=>scenario!=='direct';
 w.SVOTLifecycle.route=()=>scenario==='direct'?'direct':'service';
 nodes['ot-materiales']={innerHTML:''};
 w.otCustodiaRenderMateriales(original);
 assert.equal(nodes['ot-materiales'].innerHTML.includes('>Deshacer entrega</button>'),scenario!=='direct');
 w.SVOTLifecycle.save=async(ot,changes)=>{requests.push(clone(changes));return {ot:{...ot,_svListRevision:2,materiales:[{...ot.materiales[0],entregada:0}]}};};
 await Promise.all([w.otCustodiaDeshacerEntrega(0),w.otCustodiaDeshacerEntrega(0)]);
 assert.equal(dialogs.length,scenario==='direct'?0:1);
 if(dialogs.length)assert.match(dialogs[0],/34 × FIC-A/);
 assert.deepEqual(requests,scenario==='confirm'?[{undoDelivery:'remito01'}]:[]);
 assert.equal(original.materiales[0].entregada,scenario==='confirm'?0:34);
});
