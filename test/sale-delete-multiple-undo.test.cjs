'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {digest}=require('../cotizador/labor-guard');
const List=require('../cotizador/record-list-model');
const Financial=require('../cotizador/sale-financial-dependencies-model');
const {createSaleDeleteHttpAdapter,PATH}=require('../cotizador/sale-delete-http-adapter');
const stock='sisventas/inventario_operativo/p',order='sisventas/ordenes_trabajo/ot';
async function setup(general,steps=[3],shared=false){
 const row={cod:'P',desc:'Producto',productoKey:'p',vendida:3,entregada:0,instalada:0,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false};
 const ot={id:'OT-X',ventaFbKey:'s',tecnico:'Demo',estado:'en_curso',materiales:[row],audit:[]};
 const sale={id:'V-001',clienteFbKey:'c',responsableUid:'u',total:100,fecha:'2026-11-01'};
 const inventory={general,reservado:5,consumido:0,enCompra:7,_svReadRevision:1,asignaciones:{foreign:{reservado:5,consumido:0}}};
 const ventas={s:sale},presupuestos={};
 if(shared){
  sale.presupuestoFbKey='b';
  ventas.t={...sale,id:'V-002',total:90};
  presupuestos.b={id:'P-001',ventaGeneradaId:sale.id,items:[{qty:1,costo:14}],audit:[{accion:'Original'}]};
 }
 const f=await createCoordinatedBackend({ventas,presupuestos,ordenes_trabajo:{ot},inventario_operativo:{p:inventory},productos:{p:{codigo:'P',nombre:'Producto'}}});
 apply(f.state,{sv_operational_read_config:{schema:1,ready:true,generation:'fixture'},sv_record_list_config:{schema:1,ready:true},
  'sv_labor_config/otLifecycleVersion':1,'sv_labor_config/otDeliveryVersion':1,'sv_chat_roles/u':{rol:'admin',activo:true},
  'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true,ordentrabajo:true},acciones:{ventas:{eliminar:true},ot:{eliminar:true,entregarMateriales:true}}},
  [List.index+'/ordenes_trabajo']:{_svCoverage:{schema:1,ready:true,baselineCount:1,sourceHash:'a'.repeat(64)},ot:List.summary('ordenes_trabajo',ot)}});
 f.store.query=async(p,k,v)=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,r])=>r[k]===v));
 f.store.verifyOTDeliveryFence=async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)});
 const now=Date.now;
 const api=require('../cotizador/ot-lifecycle').createOTLifecycle({db:{ref:p=>({get:async()=>({val:()=>f.get(p)})})},store:f.store,guard:f.guard,enabled:true,commercialPages:true,now});
 for(const [i,qty] of steps.entries()){
  const changes=qty==='undo'?{undoDelivery:'delivery-test-000'+i}:{entregas:[{index:0,cantidad:qty}]};
  await api.execute({uid:'u',claims:{uid:'u'}},{id:'delivery-test-000'+(i+1),otKey:'ot',kind:'delivery',expectedOTHash:digest(f.get(order)),changes,action:'Entrega ficticia'});
 }
 if(steps.length===1)a.equal(f.get(order).deshacerEntrega.transfer,Math.min(3,general));
 a.equal(f.get(stock).general,Math.max(0,general-f.get(order).materiales[0].entregada));
 apply(f.state,(await Financial.prepare({ventas:f.get('sisventas/ventas'),gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'sale-safety-real-provider'})).patch);
 f.store.saleDeleteFinancialEvidence=require('../cotizador/sale-financial-dependencies-provider').create();
 f.store.saleDeleteFenceReady=true;f.store.saleDeleteActivityFenceReady=true;
 const adapter=createSaleDeleteHttpAdapter({authorize:f.gateway.authorize,guard:f.guard,store:f.store,enabled:true,now});
 const body={id:'sale-delete-sealed-0001',ventaKey:'s',expectedHash:digest(f.get('sisventas/ventas/s')),undoUnperformedDelivery:true};
 return {...f,body,run:()=>adapter.handle({method:'POST',url:PATH,headers:{authorization:'Bearer fixture-token'}},body)};
}
const pre=[1,'undo',2,'undo'];
for(const steps of [pre,[...pre,3],[...pre,1,2],[...pre,1,1,1]])for(const general of [0,2,5]){
 test('net '+steps.join('/')+' G'+general+' ACK loss and recovery',async()=>{
  const f=await setup(general,steps);
  const prior=f.get(stock),saves=f.commits.length;
  if(steps===pre)delete f.body.undoUnperformedDelivery;
  const commit=f.store.commit.bind(f.store);
  f.store.commit=async(...args)=>{await commit(...args);throw Error('fixture lost ACK');};
  await a.rejects(f.run(),/fixture lost ACK/);
  a.equal(f.commits.length,saves+1);
  a.equal(f.get(order),null);a.equal(f.get('sisventas/ventas/s'),null);
  const after=f.get(stock);
  a.equal(after.general,general);a.equal(after.reservado,5);a.equal(after.enCompra,7);
  a.deepEqual(after.asignaciones.foreign,prior.asignaciones.foreign);
  if(steps===pre)a.deepEqual(after,prior);
  const saved=structuredClone(f.state);
  a.equal((await f.run()).body.committed,true);
  a.deepEqual(f.state,saved);a.equal(f.commits.length,saves+1);
 });
}
for(const steps of [pre,[...pre,1,2]])for(const [name,change] of [
 ['missing proof',s=>delete s.sv_labor_receipts['delivery-test-0002']],
 ['foreign actor',s=>s.sv_labor_receipts['delivery-test-0001'].actorUid='other'],
 ['wrong OT',s=>s.sv_labor_receipts['delivery-test-0003'].result.otKey='other'],
 ['invalid amount',s=>Object.values(s.sisventas.ordenes_trabajo.ot.audit).find(x=>x.tipo==='entrega_deshecha').reintegro++],
 ['orphan',s=>Object.assign(s.sisventas.inventario_operativo.p,{regularizacionesOT:{'delivery-test-0001':{x:{venta:'s'}}}})]
]){
 test(steps.join('/')+' rejects '+name,async()=>{
  const f=await setup(2,steps);
  change(f.state);const before=structuredClone(f.state);
  await a.rejects(f.run(),{code:'SV_SALE_DELETE_STOCK_REVIEW'});
  a.deepEqual(f.state,before);
 });
}
function harness(f){
 const records=new Map(),actor={uid:'u',claims:{uid:'u'}};
 const provider={putIfAbsent(id,r){if(!records.has(id))records.set(id,structuredClone(r));},read:id=>structuredClone(records.get(id)??null)};
 const create=()=>require('../cotizador/sale-delete-command').createSaleDeleteCommand({guard:f.guard,store:f.store,enabled:true,
  verifyActor:async who=>a.equal(who.uid,'u'),definitiveBackup:provider});
 return {records,actor,provider,create};
}
test('read-only recovery after lost ACK checks backup, actor, sale and current authority',async()=>{
 const f=await setup(2,[...pre,1,2]),{actor,records,create}=harness(f);
 const original=f.get(order),commit=f.store.commit.bind(f.store),count=f.commits.length;
 a.equal((await create().resolve(actor,f.body)).status,'pending');
 f.store.commit=async(...args)=>{await commit(...args);throw Error('lost ACK');};
 await a.rejects(create().execute(actor,f.body),/lost ACK/);
 const record=records.get(f.body.id);
 a.deepEqual(record.originals[order],original);
 a.deepEqual(Object.keys(record.originals).sort(),[stock,order,'sisventas/ventas/s'].sort());
 a.equal((await create().resolve(actor,f.body)).status,'committed');
 await a.rejects(create().resolve(actor,{...f.body,ventaKey:'other'}),/incompatible/);
 const receipt=f.state.sv_labor_receipts[f.body.id];
 receipt.actorUid='other';
 await a.rejects(create().resolve(actor,f.body),/incompatible/);
 receipt.actorUid='u';record.originals[stock].general++;
 await a.rejects(create().resolve(actor,f.body),/respaldo/);
 f.state.sv_chat_roles.u.activo=false;
 await a.rejects(create().resolve(actor,f.body),/administrador/);
 a.equal(f.commits.length,count+1);
});
for(const mode of ['lost','concurrent','corrupt'])test('backup '+mode+' cannot remove original records',async()=>{
 const f=await setup(2,[...pre,1,2]),{actor,provider,create}=harness(f);
 const original=f.get('sisventas'),count=f.commits.length;
 const write=provider.putIfAbsent;
 provider.putIfAbsent=(id,r)=>{
  if(mode==='lost')return;
  if(mode==='corrupt')r.originals[stock].general++;
  write(id,r);
  if(mode==='concurrent'){
   f.state.sisventas.inventario_operativo.p.enCompra++;
   original.inventario_operativo.p.enCompra++;
  }
 };
 await a.rejects(create().execute(actor,f.body),mode==='concurrent'?/vínculos|respaldo|cambi/:/respaldo/);
 a.deepEqual(f.get('sisventas'),original);a.equal(f.commits.length,count);
 a.equal((await create().resolve(actor,f.body)).status,'pending');
});
test('definitive deletion preserves shared budget and excludes other sale from backup',async()=>{
 const f=await setup(2,pre,true),{actor,records,create}=harness(f);
 delete f.body.undoUnperformedDelivery;
 const budget=f.get('sisventas/presupuestos/b'),other=f.get('sisventas/ventas/t');
 const cmd=create();
 a.equal((await cmd.preview(actor,f.body)).presupuestos,1);
 await cmd.execute(actor,f.body);
 a.deepEqual(f.get('sisventas/presupuestos/b'),budget);
 a.deepEqual(f.get('sisventas/ventas/t'),other);
 a.deepEqual(Object.keys(records.get(f.body.id).originals).sort(),[order,'sisventas/ventas/s']);
});

const Archive=require('../cotizador/sale-delete-backup-v4');
const Sql=require('./helpers/delete-immutable-sqlite.cjs');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function storage(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-sale-archive-'));
 const file=path.join(dir,'archive.sqlite');
 const connections=new Set();
 function open(){const db=new DatabaseSync(file);connections.add(db);return db;}
 function close(db){db.close();connections.delete(db);}
 t.after(()=>{for(const db of connections)db.close();fs.rmSync(dir,{recursive:true,force:true});});
 const db=open();
 Sql.install(db,'sale');
 const access=(db,change={})=>Archive.create({databaseId:'fixture',cutId:'cut1',storage:Sql.saleStorage(db),...change});
 return {db,open,close,access};
}
function definitive(f,provider){
 return require('../cotizador/sale-delete-command').createSaleDeleteCommand({guard:f.guard,store:f.store,
  enabled:true,verifyActor:actor=>a.equal(actor.uid,'u'),definitiveBackup:provider});
}
const operator={uid:'u',claims:{uid:'u'}},badArchive={code:'SV_SALE_DELETE_BACKUP'};
test('Respaldo durable de venta, pérdida de acuse, reinicio del proveedor y lectura sin reenvío',async t=>{
 const f=await setup(2,[...pre,1,2],true),{db,access,open,close}=storage(t);
 const before=f.get('sisventas'),writes=f.commits.length,commit=f.store.commit;
 f.store.commit=async(...args)=>{await commit(...args);throw Error('lost ACK');};
 const provider=access(db);
 await a.rejects(definitive(f,provider).execute(operator,f.body),/lost ACK/);
 a.equal(f.commits.length,writes+1);
 const after=f.get('sisventas');
 a.deepEqual(after.presupuestos,before.presupuestos);
 a.deepEqual(after.ventas,{t:before.ventas.t});
 a.equal(after.inventario_operativo.p.general,2);
 a.deepEqual(after.inventario_operativo.p.asignaciones,{foreign:before.inventario_operativo.p.asignaciones.foreign});
 a.equal(after.inventario_operativo.p.enCompra,before.inventario_operativo.p.enCompra);
 a.equal(after.inventario_operativo.p.reservado,5);
 close(db);
 const fresh=open(),reader=access(fresh),record=await reader.read(f.body.id);
 a.deepEqual(record.originals,{[stock]:before.inventario_operativo.p,[order]:before.ordenes_trabajo.ot,
  'sisventas/ventas/s':before.ventas.s});
 const status=()=>definitive(f,reader).resolve(operator,f.body);
 a.equal((await status()).status,'committed');
 record.originals[stock].general=91;
 await a.rejects(reader.putIfAbsent(f.body.id,record),badArchive);
 a.deepEqual((await reader.read(f.body.id)).originals[stock],before.inventario_operativo.p);
 for(const change of [{databaseId:'other'},{cutId:'cut2'}]){
  const other=access(fresh,change);
  a.equal(await other.read(f.body.id),null);
  await a.rejects(definitive(f,other).resolve(operator,f.body),/respaldo/);
 }
 const second=open();
 for(const sql of ['UPDATE sale_backups SET raw=raw','DELETE FROM sale_backups',
  'INSERT OR REPLACE INTO sale_backups SELECT * FROM sale_backups']){
  a.throws(()=>second.exec(sql),/immutable/);
 }
 a.equal((await status()).status,'committed');
 a.equal(second.prepare('SELECT count(*) n FROM sale_backups').get().n,1);
 a.deepEqual(f.get('sisventas'),after);a.equal(f.commits.length,writes+1);
});
test('Una reserva de respaldo no acredita el borrado si la venta cambió antes de confirmar',async t=>{
 const f=await setup(5,[3]),{db,access}=storage(t);
 const arch=access(db),prior=f.get('sisventas'),count=f.commits.length;
 const command=definitive(f,{...arch,async putIfAbsent(id,record){
  await arch.putIfAbsent(id,record);
  f.state.sisventas.ventas.s.total=105;prior.ventas.s.total=105;
 }});
 await a.rejects(command.execute(operator,f.body),/cambi/);
 a.deepEqual(f.get('sisventas'),prior);
 a.equal((await command.resolve(operator,f.body)).status,'pending');
 a.equal((await arch.read(f.body.id)).originals['sisventas/ventas/s'].total,100);
 a.equal(f.commits.length,count);
});
test('Dos proveedores y un ID, sólo gana un original exacto y se admite el mismo contenido reordenado',async t=>{
 const {db,access,open}=storage(t),one=access(db),two=access(open()),id='fixture-delete-02';
 const record={id,actorUid:'u',request:'b'.repeat(64),schema:1,saleKey:'s',originals:{'sisventas/ventas/s':{total:23,id:'S'}}};
 const other={...record,actorUid:'v'};
 const outcomes=await Promise.allSettled([one.putIfAbsent(id,record),two.putIfAbsent(id,other)]);
 a.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
 a.equal(outcomes.find(x=>x.status==='rejected').reason.code,badArchive.code);
 const saved=await two.read(id);
 a.ok([record.actorUid,other.actorUid].includes(saved.actorUid));
 await one.putIfAbsent(id,Object.fromEntries(Object.entries(saved).reverse()));
 a.equal(db.prepare('SELECT count(*) n FROM sale_backups').get().n,1);
 for(const change of [{originals:{}},{saleKey:'x'},{request:'x'},{id:'other'},{extra:true},
  {originals:{...saved.originals,'sisventas/ventas/t':{}}},{originals:{...saved.originals,'sisventas/presupuestos/b':{}}}]){
  await a.rejects(one.putIfAbsent(id,{...saved,...change}),badArchive);
 }
 a.deepEqual(await one.read(id),saved);
});
test('El proveedor no acepta una copia en memoria, una tabla sin defensas o una copia cambiada',async t=>{
 const mem=new DatabaseSync(':memory:');
 try{a.throws(()=>Sql.saleStorage(mem));}finally{mem.close();}
 const f=await setup(0,[3]),{db,access}=storage(t),provider=access(db);
 db.exec('DROP TRIGGER lock_sale_backups_DELETE');
 const before=f.get('sisventas'),count=f.commits.length;
 await a.rejects(definitive(f,provider).execute(operator,f.body),badArchive);
 a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,count);
 const broken=access(db,{storage:{insertOnce:()=>true,lookup:()=>'{bad'}});
 await a.rejects(definitive(f,broken).execute(operator,f.body),badArchive);
 a.equal(f.commits.length,count);a.deepEqual(f.get('sisventas'),before);
});
