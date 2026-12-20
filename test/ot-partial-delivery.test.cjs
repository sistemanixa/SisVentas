'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs'),{apply}=require('./helpers/labor-ui-flow.cjs');
const {createOTLifecycle}=require('../cotizador/ot-lifecycle'),{digest}=require('../cotizador/labor-guard'),Policy=require('../cotizador/ot-lifecycle-policy'),Index=require('../cotizador/record-list-model');
async function fixture({held=0,role='admin',additional=false,deployed=false}={}){
 const material={cod:'P-FICTICIO',productoKey:'p',vendida:3,entregada:0,instalada:0,devuelta:0,custodiaActiva:false};
 const ot={id:'OT-FICTICIA',clienteFbKey:'c',ventaFbKey:'s',ventaId:'V-FICTICIA',tecnico:'Técnico ficticio',estado:'en_curso',materiales:[material],audit:[]};
 if(additional)ot.materiales.push({...material,vendida:1,adicionalOT:true});
 const other={...structuredClone(ot),id:'OT-OTRA',materiales:[{...material,entregada:held,custodiaActiva:held>0}]};
 const sale={id:'V-FICTICIA',fecha:'2026-10-20',clienteFbKey:'c',responsableUid:'u',total:300,subtotal:300,iva:0,conIva:false,items:[{cod:material.cod,qty:3,punit:100,sub:300,costoUnitarioCompra:10,costoTotalCompra:30}]};
 const f=await createCoordinatedBackend({ventas:{s:sale},pagos:{p:{ventaFbKey:'s',monto:40,fecha:sale.fecha}},ordenes_trabajo:{ot,other},inventario_operativo:{p:{general:4,reservado:7,consumido:0,enCompra:1,_svReadRevision:1,asignaciones:{s:{reservado:2,consumido:0},foreign:{reservado:5,consumido:0}}}},comisiones:{sentinel:{monto:7}},productos:{p:{codigo:material.cod,nombre:'Producto ficticio'}}});
 apply(f.state,{sv_operational_read_config:{schema:1,ready:true,generation:'stock-generation'},sv_record_list_config:{schema:1,ready:true},'sv_labor_config/otLifecycleVersion':1,'sv_labor_config/otDeliveryVersion':1,'sv_chat_roles/u':{rol:role,activo:true},['sv_permisos/'+role]:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true}}},[Index.index+'/ordenes_trabajo']:{_svCoverage:{schema:1,ready:true,baselineCount:2,sourceHash:'a'.repeat(64)},ot:Index.summary('ordenes_trabajo',ot),other:Index.summary('ordenes_trabajo',other)}});
 f.store.query=async(p,field,value)=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,r])=>r[field]===value));
 f.store.verifyOTDeliveryFence=async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)});
 const commit=f.store.commit;f.store.commit=async(patch,lease,actor)=>{Policy.validate(actor,f.get('sv_chat_roles/u'),f.get('sv_permisos/'+role));assert.equal(Policy.token(actor,lease).svOTLifecycleKind,'delivery');return commit(patch,lease,actor);};
 const deployedGuard=deployed?require('../cotizador/labor-guard').createLaborGuard({store:f.store,operationalSummaries:true,commercialPages:true,delay:async()=>{}}):f.guard;const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})},api=createOTLifecycle({db,store:f.store,guard:deployedGuard,enabled:true,commercialPages:true,now:()=>1792530000000}),identity={uid:'u',claims:{uid:'u'}};
 const body=(otKey='ot',cantidad=2,id='delivery-fictional-1')=>({id,otKey,kind:'delivery',expectedOTHash:digest(f.get('sisventas/ordenes_trabajo/'+otKey)),changes:{entregas:[{index:0,cantidad}]},action:'Entrega ficticia'});
 return{...f,api,identity,body};
}
for(const role of ['admin','administrativo'])test('actual lifecycle delivery2of3 commits OT, reservation receipt and H7 without changing finances '+role,async()=>{const f=await fixture({role}),before=structuredClone(f.state.sisventas),request=f.body();assert.equal((await f.api.available(f.identity,{otKey:'ot',kind:'delivery'})).ready,true);assert.equal((await f.api.execute(f.identity,request)).committed,true);const ot=f.get('sisventas/ordenes_trabajo/ot');assert.equal(ot.materiales[0].entregada,2);assert.equal(ot.materiales[0].vendida,3);assert.equal(ot.remitosEntrega[request.id].items[0].cantidad,2);assert.equal(f.commits.length,1);assert.equal(f.get('sisventas/inventario_operativo/p/reservado'),7);assert.equal(f.get('sisventas/inventario_operativo/p/general'),4);assert.equal(f.get('sisventas/inventario_operativo/p/consumido'),0);assert.equal(f.get('sisventas/inventario_operativo/p/asignaciones/foreign/reservado'),5);assert.equal(f.get('sisventas/listados_resumen/ordenes_trabajo/ot/materiales/0/entregada'),2);assert.equal(f.get('sv_client_history/v1/sources/ordenes_trabajo/ot/row/key'),'ot');for(const domain of ['ventas','pagos','comisiones','ctaemp'])assert.deepEqual(f.get('sisventas/'+domain),before[domain]);const saved=structuredClone(f.state.sisventas);await f.api.execute(f.identity,request);assert.equal(f.commits.length,1);assert.deepEqual(f.state.sisventas,saved);});
test('lost response after real guard commit recovers same receipt without second delivery',async()=>{const f=await fixture(),commit=f.store.commit;let lost=false;f.store.commit=async(...args)=>{await commit(...args);if(!lost){lost=true;throw Error('FICTITIOUS_ACK_LOST');}};const request=f.body();await assert.rejects(f.api.execute(f.identity,request),/ACK_LOST/);assert.equal(f.commits.length,1);assert.equal((await f.api.execute(f.identity,request)).committed,true);assert.equal(f.commits.length,1);assert.equal(Object.keys(f.get('sisventas/ordenes_trabajo/ot/remitosEntrega')).length,1);});
test('two OTs cannot reuse custody: later delivery transfers free general stock into its own reservation',async()=>{const f=await fixture();await f.api.execute(f.identity,f.body());await f.api.execute(f.identity,f.body('other',1,'delivery-other-1'));assert.equal(f.commits.length,2);assert.equal(f.get('sisventas/inventario_operativo/p/general'),3);assert.equal(f.get('sisventas/inventario_operativo/p/reservado'),8);assert.equal(f.get('sisventas/inventario_operativo/p/asignaciones/foreign/reservado'),5);assert.equal(f.get('sisventas/inventario_operativo/p/consumido'),0);});

test('concurrent confirmations serialize and each has separate stock backing without duplicate consumption',async()=>{const f=await fixture(),outcomes=await Promise.allSettled([f.api.execute(f.identity,f.body()),f.api.execute(f.identity,f.body('other',2,'delivery-other-1'))]);assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,2);assert.equal(f.commits.length,2);assert.equal(f.get('sisventas/ordenes_trabajo/ot/materiales/0/entregada')+f.get('sisventas/ordenes_trabajo/other/materiales/0/entregada'),4);assert.equal(f.get('sisventas/inventario_operativo/p/consumido'),0);assert.equal(f.get('sisventas/inventario_operativo/p/general'),2);assert.equal(f.get('sisventas/inventario_operativo/p/reservado'),9);});

test('fractional original/additional rows of same code retain separate quantities and receipt lines',async()=>{const f=await fixture({additional:true}),request=f.body();request.changes.entregas=[{index:0,cantidad:0.5},{index:1,cantidad:0.75}];await f.api.execute(f.identity,request);const ot=f.get('sisventas/ordenes_trabajo/ot');assert.equal(ot.materiales[0].entregada,0.5);assert.equal(ot.materiales[1].entregada,0.75);assert.deepEqual(ot.remitosEntrega[request.id].items.map(r=>[r.index,r.cantidad,r.adicional]),[[0,0.5,false],[1,0.75,true]]);assert.equal(f.get('sisventas/inventario_operativo/p/asignaciones/s/reservado'),2);});
test('decimal quantity pool0.3 minus held0.1 permits exactly0.2 without a floating-point tolerance',async()=>{const f=await fixture({held:0.1}),historyBefore=f.get('sv_client_history/v1/sources/ordenes_trabajo/ot');f.state.sisventas.inventario_operativo.p.reservado=5.3;f.state.sisventas.inventario_operativo.p.asignaciones.s.reservado=0.3;await f.api.execute(f.identity,f.body('ot',0.2));assert.equal(f.get('sisventas/ordenes_trabajo/ot/materiales/0/entregada'),0.2);assert.equal(f.get('sisventas/inventario_operativo/p/asignaciones/s/reservado'),0.3);assert.deepEqual(f.get('sv_client_history/v1/sources/ordenes_trabajo/ot'),historyBefore,'H7 does not expose custody quantities; its unchanged source must remain identical');assert.equal(f.get('sisventas/listados_resumen/ordenes_trabajo/ot/materiales/0/entregada'),0.2);});
test('incomplete summary index cannot omit another original OT holding the same stock',async()=>{const f=await fixture({held:1});delete f.state.sisventas.listados_resumen.ordenes_trabajo.other;await assert.rejects(f.api.execute(f.identity,f.body()),{statusCode:503});assert.equal(f.commits.length,0);});
test('receipt recovery revalidates permission and never returns after revocation',async()=>{const f=await fixture(),request=f.body();await f.api.execute(f.identity,request);f.state.sv_permisos.admin.acciones.ot.entregarMateriales=false;await assert.rejects(f.api.execute(f.identity,request),{statusCode:403});assert.equal(f.commits.length,1);});
test('existing custody remains backed and only new delivery deficit is regularized when general is empty',async()=>{const f=await fixture({held:1});f.state.sisventas.inventario_operativo.p.general=0;const request=f.body();await f.api.execute(f.identity,request);assert.equal(f.get('sisventas/ordenes_trabajo/ot/materiales/0/entregada'),2);assert.equal(f.get('sisventas/inventario_operativo/p/asignaciones/s/reservado'),3);assert.equal(f.get('sisventas/inventario_operativo/p/asignaciones/foreign/reservado'),5);assert.equal(f.get('sisventas/inventario_operativo/p/regularizacionesOT/'+request.id+'/r0/regularization'),1);});

test('technical session cannot deliver even with the action explicitly granted',async()=>{const f=await fixture({role:'tecnico'});await assert.rejects(f.api.execute(f.identity,f.body()),{statusCode:403});assert.equal(f.commits.length,0);});
for(const variation of ['fence','coverage','generation','stockRevision','legacy','duplicate','over','viewAs','revoked','changedHash'])test('delivery rejects '+variation+' without business writes',async()=>{const f=await fixture(),body=f.body();if(variation==='fence')delete f.store.verifyOTDeliveryFence;if(variation==='coverage')delete f.state.sisventas.listados_resumen.ordenes_trabajo._svCoverage;if(variation==='generation')delete f.state.sv_operational_read_config.generation;if(variation==='stockRevision')f.state.sisventas.inventario_operativo.p._svReadRevision=-1;if(variation==='legacy'){delete f.state.sisventas.ordenes_trabajo.other.materiales[0].devuelta;f.state.sisventas.listados_resumen.ordenes_trabajo.other=Index.summary('ordenes_trabajo',f.state.sisventas.ordenes_trabajo.other);}if(variation==='duplicate')body.changes.entregas.push({...body.changes.entregas[0]});if(variation==='over')body.changes.entregas[0].cantidad=4;if(variation==='viewAs')f.identity.viewing=true;if(variation==='revoked')f.state.sv_permisos.admin.acciones.ot.entregarMateriales=false;if(variation==='changedHash')body.expectedOTHash='a'.repeat(64);const before=structuredClone(f.state.sisventas);await assert.rejects(f.api.execute(f.identity,body));assert.equal(f.commits.length,0);assert.deepEqual(f.state.sisventas,before);});
test('same id with a different partial quantity is a conflict, not another remito',async()=>{const f=await fixture(),request=f.body();await f.api.execute(f.identity,request);await assert.rejects(f.api.execute(f.identity,{...request,changes:{entregas:[{index:0,cantidad:1}]}}),{statusCode:409});assert.equal(f.commits.length,1);});
test('existing client lifecycle transport sends changes.entregas to real delivery command, never an SDK mutation',async()=>{const f=await fixture(),calls=[],client=require('../js/modules/ot-lifecycle').create({currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},fbRef:(_,p)=>p,fbGet:async p=>({val:()=>f.get(p)}),crypto:{randomUUID:()=> 'client-delivery-fictional'},SVLaborWrites:{hash:async value=>digest(value)},SVLaborWriteRecovery:{assertAvailable(){},execute:async(meta,send)=>send()},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},fetch:async(url,args)=>{calls.push([url,args.method]);const body=await(url.includes('/disponible')?f.api.available(f.identity,{otKey:'ot',kind:'delivery'}):f.api.execute(f.identity,JSON.parse(args.body)));return{ok:true,status:200,json:async()=>body};}}),context={...f.get('sisventas/ordenes_trabajo/ot'),fbKey:'ot'};const deliveryTicket=Symbol(),prepared=await client.prepare(context,{kind:'delivery',deliveryTicket,stockIndexes:[0]});const result=await client.save(context,{entregas:[{index:0,cantidad:2}]},{kind:'delivery',prepared,deliveryTicket,action:'Entrega parcial ficticia'});assert.equal(result.confirmed,true);assert.equal(result.ot.materiales[0].entregada,2);assert.equal(f.commits.length,1);assert.equal(calls.length,2);assert(calls[1][0].endsWith('/ot/ciclo'));assert.equal(calls[1][1],'POST');});
test('stock changes and permission revocation at the final check prevent the whole commit',async()=>{for(const change of ['stock','permission']){const f=await fixture(),read=f.store.read;let count=0;f.store.read=async p=>{if(p==='sisventas/listados_resumen/ordenes_trabajo'&&++count===2){if(change==='stock')f.state.sisventas.inventario_operativo.p._svReadRevision++;else f.state.sv_permisos.admin.acciones.ot.entregarMateriales=false;}return read(p);};await assert.rejects(f.api.execute(f.identity,f.body()));assert.equal(f.commits.length,0);assert.equal(f.get('sisventas/ordenes_trabajo/ot/materiales/0/entregada'),0);}});

function legacyProducts(f,{alias=false}={}){for(const id of ['ot','other']){const ot=f.state.sisventas.ordenes_trabajo[id];delete ot.materiales[0].productoKey;if(alias){ot.materiales[0].codigo=ot.materiales[0].cod;delete ot.materiales[0].cod;}f.state.sisventas.listados_resumen.ordenes_trabajo[id]=Index.summary('ordenes_trabajo',ot);}}
for(const alias of [false,true])test('legacy '+(alias?'codigo':'cod')+' uniquely resolves authoritative catalog while recording reservation proof',async()=>{
 const f=await fixture();legacyProducts(f,{alias});const inventory=structuredClone(f.state.sisventas.inventario_operativo);
 await f.api.execute(f.identity,f.body());assert.equal(f.get('sisventas/ordenes_trabajo/ot/materiales/0/entregada'),2);assert.equal(f.get('sisventas/ordenes_trabajo/ot/materiales/0/productoKey'),'p');for(const field of ['general','reservado','consumido'])assert.equal(f.state.sisventas.inventario_operativo.p[field],inventory.p[field]);assert.deepEqual(f.state.sisventas.inventario_operativo.p.asignaciones,inventory.p.asignaciones);assert.equal(Object.keys(f.state.sisventas.inventario_operativo.p.rendicionesOT).length,1);assert.equal(f.get('sisventas/ordenes_trabajo/other/materiales/0/productoKey'),null);
});
test('legacy ambiguous catalog code rejects without choosing a homonym',async()=>{
 const f=await fixture();legacyProducts(f);f.state.sisventas.productos.p2={codigo:'P-FICTICIO'};
 await assert.rejects(f.api.execute(f.identity,f.body()),{code:'SV_OT_DELIVERY_PRODUCT'});assert.equal(f.commits.length,0);
});
test('legacy secondary destination custody is still deducted after code resolution',async()=>{
 const f=await fixture({held:1});legacyProducts(f);const other=f.state.sisventas.ordenes_trabajo.other;other.ventaFbKey='foreign-sale';Object.assign(other.materiales[0],{destinoVenta:'nueva',ventaDestinoFbKey:'s'});f.state.sisventas.listados_resumen.ordenes_trabajo.other=Index.summary('ordenes_trabajo',other);
 await f.api.execute(f.identity,f.body());assert.equal(f.commits.length,1);assert.equal(f.get('sisventas/inventario_operativo/p/general'),3);assert.equal(f.get('sisventas/inventario_operativo/p/asignaciones/s/reservado'),3);
});
test('catalog resolution is queried again immediately before commit',async()=>{
 const f=await fixture();legacyProducts(f);const query=f.store.query;let count=0;f.store.query=async(p,field,value)=>{if(p==='sisventas/productos'&&field==='codigo'&&++count===2)f.state.sisventas.productos.p2={codigo:value};return query(p,field,value);};
 await assert.rejects(f.api.execute(f.identity,f.body()),{code:'SV_OT_DELIVERY_CONFLICT'});assert.equal(f.commits.length,0);
});

test('deployed operational configuration delivers atomically without enabling H7 or account writers',async()=>{const f=await fixture({deployed:true});delete f.state.sv_labor_config.otDeliveryVersion;delete f.state.sv_client_history_config;delete f.state.sv_client_accounts_config;const history=structuredClone(f.get('sv_client_history')),accounts=structuredClone(f.get('sv_client_accounts'));assert.equal((await f.api.available(f.identity,{otKey:'ot',kind:'delivery'})).atomicStock,true);await f.api.execute(f.identity,f.body());assert.equal(f.commits.length,1);assert.equal(f.get('sisventas/ordenes_trabajo/ot/materiales/0/entregada'),2);assert.equal(f.get('sisventas/inventario_operativo/p/reservado'),7);assert.deepEqual(f.get('sv_client_history'),history);assert.deepEqual(f.get('sv_client_accounts'),accounts);});
test('four product delivery bounds independent reads and revalidates each stock once with delayed network',async()=>{
 const f=await fixture({deployed:true}),ot=f.state.sisventas.ordenes_trabajo.ot,template=structuredClone(ot.materiales[0]);
 for(let i=1;i<4;i++){const p='p'+i,code='FICTICIO-'+i;ot.materiales.push({...template,cod:code,productoKey:p,vendida:1});f.state.sisventas.productos[p]={codigo:code};f.state.sisventas.inventario_operativo[p]={general:1,reservado:0,consumido:0,asignaciones:{},_svReadRevision:1};}
 f.state.sisventas.listados_resumen.ordenes_trabajo.ot=Index.summary('ordenes_trabajo',ot);
 const read=f.store.read,counts=new Map();let active=0,peak=0,delayed=0;
 f.store.read=async path=>{if(!/^sisventas\/(productos|inventario_operativo)\//.test(path))return read(path);counts.set(path,(counts.get(path)||0)+1);active++;peak=Math.max(peak,active);delayed++;try{await new Promise(resolve=>setTimeout(resolve,200));return await read(path);}finally{active--;}};
 const body=f.body();body.changes.entregas=ot.materiales.map((m,index)=>({index,cantidad:1}));const started=Date.now();await f.api.execute(f.identity,body);const elapsed=Date.now()-started;
 assert.equal(f.commits.length,1);assert(peak>=4&&peak<=6,'independent bounded batch');for(const p of ['p','p1','p2','p3'])assert.equal(counts.get('sisventas/inventario_operativo/'+p),2,'one original + one fresh stock read');assert(elapsed<delayed*200,'parallel waits reduce the serial network bound');
 console.log('Fictitious four-product delivery: '+delayed+' delayed reads, peak '+peak+', elapsed '+elapsed+'ms, serialized network bound '+delayed*200+'ms');
});

test('delivery reuses full primary OT rows and still validates the final query',async()=>{
 const f=await fixture({deployed:true}),root='sisventas/ordenes_trabajo';
 f.state.sisventas.ordenes_trabajo.ot.notasTecnico='x'.repeat(1390000);
 apply(f.state,{[Index.index+'/ordenes_trabajo/ot']:Index.summary('ordenes_trabajo',f.state.sisventas.ordenes_trabajo.ot)});
 let bytes=0,calls=0,other=0,queries=0;
 for(const name of ['read','readAsUser','query']){
  const fn=f.store[name].bind(f.store);
  f.store[name]=async(...args)=>{
   const result=await fn(...args);
   if(args[0]===root&&name==='query')queries++;
   if(args[0]===root+'/other'&&name==='read')other++;
   bytes+=Buffer.byteLength(JSON.stringify(result??null));calls++;
   return result;
  };
 }
 await f.api.execute(f.identity,f.body());
 console.log({bytes,calls,other,queries});
 assert.equal(f.commits.length,1);assert.equal(queries,2);assert.equal(other,0);
});
test('delivery rejects another OT changed at the final sale query',async()=>{
 const f=await fixture({deployed:true}),fn=f.store.query;let calls=0;
 f.store.query=async(...args)=>{
  if(args[0]==='sisventas/ordenes_trabajo'&&++calls===2)f.state.sisventas.ordenes_trabajo.other.observaciones='concurrent';
  return fn(...args);
 };
 await assert.rejects(f.api.execute(f.identity,f.body()),{code:'SV_OT_DELIVERY_CONFLICT'});
 assert.equal(calls,2);assert.equal(f.commits.length,0);
});

async function deliveredFixture(qty,general,role='admin'){
 const f=await fixture({role}),db=f.state.sisventas,ot=db.ordenes_trabajo.ot,inv=db.inventario_operativo.p;
 ot.materiales[0].vendida=qty;
 inv.general=general;inv.reservado=5;inv.asignaciones.s.reservado=0;
 apply(f.state,{[Index.index+'/ordenes_trabajo/ot']:Index.summary('ordenes_trabajo',ot)});
 const cmd=f.body('ot',qty);
 await f.api.execute(f.identity,cmd);
 const undo={...f.body('ot',qty,'undo-delivery-0001'),changes:{undoDelivery:cmd.id}};
 return {f,db,undo};
}
for(const [qty,general] of [[34,0],[3,2],[1,5]])test('deshacer entrega '+qty+' con stock '+general,async()=>{
 const {f,db,undo}=await deliveredFixture(qty,general);
 const sales=structuredClone([db.ventas,db.pagos,db.comisiones]);
 assert.equal(db.inventario_operativo.p.general,Math.max(0,general-qty));
 await f.api.execute(f.identity,undo);
 const ot=db.ordenes_trabajo.ot,inv=db.inventario_operativo.p;
 assert.equal(ot.materiales[0].entregada,0);
 assert.equal(ot.remitosEntrega,undefined);
 assert.equal(ot.audit.at(-1).ajusteAnulado,Math.max(0,qty-general));
 assert.equal(inv.general,general);assert.equal(inv.reservado,5);
 assert.equal(inv.asignaciones.foreign.reservado,5);assert.equal(inv.regularizacionesOT,undefined);
 assert.deepEqual([db.ventas,db.pagos,db.comisiones],sales);
 const snapshot=structuredClone(db);
 await f.api.execute(f.identity,undo);
 assert.deepEqual(db,snapshot);
 await f.api.execute(f.identity,f.body('ot',qty,'another-delivery-0002'));
 assert.equal(db.ordenes_trabajo.ot.remitosEntrega['another-delivery-0002'].numero,'RE-OT-FICTICIA-2');
});
for(const kind of ['role','stock','row','tamper'])test('deshacer rechaza '+kind,async()=>{
 const {f,db,undo}=await deliveredFixture(3,2,kind==='role'?'administrativo':'admin');
 if(kind==='stock')db.inventario_operativo.p.general++;
 if(kind==='row')db.ordenes_trabajo.ot.materiales[0].instalada=1;
 if(kind==='tamper')db.ordenes_trabajo.ot.deshacerEntrega.transfer=0;
 undo.expectedOTHash=digest(db.ordenes_trabajo.ot);
 const snapshot=structuredClone(db);
 await assert.rejects(f.api.execute(f.identity,undo));
 assert.deepEqual(db,snapshot);
});

test('deshacer la primera entrega sin inventario no genera existencias',async()=>{
 const f=await fixture(),db=f.state.sisventas;
 delete db.inventario_operativo.p;
 const cmd=f.body();
 await f.api.execute(f.identity,cmd);
 await f.api.execute(f.identity,{...f.body('ot',2,'undo-absent-0001'),changes:{undoDelivery:cmd.id}});
 const inv=db.inventario_operativo.p;
 assert.equal(inv.general,0);assert.equal(inv.reservado,0);
 assert.equal(inv.regularizacionesOT,undefined);
 assert.equal(db.ordenes_trabajo.ot.materiales[0].entregada,0);
});
