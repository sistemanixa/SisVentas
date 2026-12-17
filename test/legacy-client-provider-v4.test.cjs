'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {actor,scope,seed,publish,snapshot,derive,image,recoverableProvider}=require('./helpers/client-delete-sqlite.cjs');
const {createRecoverable}=require('../cotizador/legacy-client-delete-service-v4');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const Plan=require('../cotizador/legacy-client-delete-plan-v4');
const input={clientKey:'old'};
const ref=({clientKey,operationId})=>({clientKey,operationId});
const review={code:'SV_CLIENT_DELETE_REVIEW'};
const business=db=>['originals','derived'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY path').all());
const state=db=>[...business(db),...['requests','receipts','delete_backups','restore_receipts','backup_clock']
 .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all())];
async function sample(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-recoverable-'));
 const file=path.join(dir,'test.sqlite'),connections=[];
 const open=()=>{const db=new DatabaseSync(file,{timeout:0});connections.push(db);return db;};
 t.after(()=>{for(const db of connections)db.close();fs.rmSync(dir,{recursive:true,force:true});});
 const db=open();await seed(db);
 const live={databaseId:scope.databaseId,cutId:scope.cutId,actor:{...actor},epoch:1};
 const current=()=>live;
 const make=(checkpoint,wrap=p=>p)=>createRecoverable({current,
  provider:wrap(recoverableProvider({db:open(),current,checkpoint}))});
 return {db,live,open,current,make,port:()=>bridge({db:open(),current})};
}
test('La cobertura destructiva exige verificar también los vínculos inversos de grupos de cobro',async t=>{
 const {db}=await sample(t),cut=snapshot(db);
 delete cut.snapshot.originals['sisventas/cobros_grupos'];
 a.throws(()=>Plan.prepare({...input,...cut}),{...review,reason:'coverage'});
});
test('Una cabecera de cobro compartida impide reservar incluso sin grupo en el pago original',async t=>{
 const {db,port}=await sample(t);
 db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/cobros_grupos/g',
   JSON.stringify({pagoKeys:{p:true,another:true},cantidadImputaciones:2,monto:45}));
 const before=state(db);
 await a.rejects(port().prepare(input),{...review,reason:'external:sisventas/cobros_grupos'});
 a.deepEqual(state(db),before);
});
test('Un recibo sin respaldo no acredita una eliminación recuperable',async t=>{
 const {db,port}=await sample(t),p=port(),h=ref(await p.prepare(input));
 await p.confirm(h);
 db.exec('DROP TRIGGER lock_delete_backups_DELETE; DELETE FROM delete_backups');
 const before=state(db);
 a.deepEqual(await port().resolve(h),{status:'review'});
 a.deepEqual(state(db),before);
});
test('El corte que cambió y volvió al original invalida la preparación previa',async t=>{
 const {db,port}=await sample(t),p=port(),h=ref(await p.prepare(input));
 db.exec("UPDATE originals SET row=row||' ' WHERE path='sisventas/clientes/other'; UPDATE originals SET row=rtrim(row) WHERE path='sisventas/clientes/other'");
 const prior=business(db);
 await a.rejects(p.confirm(h),review);
 a.deepEqual(business(db),prior);
 a.equal(db.prepare('SELECT count(*) AS n FROM receipts').get().n,0);
});
test('Proveedor recuperable exige contexto completo y todos los puertos antes de operar',async t=>{
 const {db,current,open}=await sample(t);
 const base=recoverableProvider({db:open(),current}),prior=state(db);
 for(const key of Object.keys(base)){
  const p={...base};delete p[key];
  a.throws(()=>createRecoverable({provider:p,current}),review);
 }
 for(const change of [{epoch:null},{actor:{...actor,impersonating:true}},{cutId:''}]){
  a.throws(()=>createRecoverable({provider:base,current:()=>({...current(),...change})}),review);
 }
 for(const change of [{witness:null},{witness:undefined},{witness:{instance:'demo',revision:-1}},
  {actor:{...actor,uid:'other'}},{snapshot:{...snapshot(db).snapshot,cutId:'other'}}]){
  const provider={...base,inspect:()=>({...base.inspect(),...change})};
  await a.rejects(createRecoverable({provider,current}).prepare(input),review);
 }
 a.deepEqual(state(db),prior);
});
test('Restauración explícita, acuse perdido y recuperación sin un segundo intento',async t=>{
 const {db,make}=await sample(t),before=business(db);
 const deletion=make(),h=await deletion.prepare(input),id=ref(h);
 a.equal((await deletion.commit(h)).committed,true);
 const probe=make();
 a.deepEqual(await probe.resolveRestore(id),{status:'not-restored'});
 await a.rejects(probe.restore({...id,rows:[]}),review);
 await a.rejects(probe.restore({...id,clientKey:'other'}),review);
 const lost=make(mark=>{if(mark==='ack')throw Error('acuse perdido');});
 await a.rejects(lost.restore(id),{code:'SV_CLIENT_RESTORE_UNCONFIRMED',operationId:id.operationId});
 const after=state(db),ack={...id,status:'restored',restored:true,count:5};
 a.deepEqual(business(db),before);
 a.deepEqual(image(db),await derive(db));
 a.deepEqual(after.slice(2,6).map(rows=>rows.length),[1,1,1,1]);
 let calls=0;
 const reader=make(undefined,p=>({...p,conditionalRestore(){calls++;throw Error('no reenviar');}}));
 a.deepEqual(await reader.resolveRestore(id),ack);
 a.deepEqual(await reader.restore(id),ack);
 a.equal(calls,0);a.deepEqual(state(db),after);
});
test('Un acuse de transporte sin comprobante durable no confirma la baja ni la recuperación',async t=>{
 const {db,make}=await sample(t);
 const port=make(undefined,p=>({...p,readEntry(){return null;}})),h=await port.prepare(input),id=ref(h);
 await a.rejects(port.commit(h),{code:'SV_CLIENT_DELETE_UNCONFIRMED'});
 a.equal((await make().resolve(id)).committed,true);
 const after=state(db);
 const forged=make(undefined,p=>({...p,conditionalRestore:()=>({...id,count:5,restored:true,status:'restored'})}));
 await a.rejects(forged.restore(id),{code:'SV_CLIENT_RESTORE_UNCONFIRMED'});
 a.deepEqual(state(db),after);
});
test('Revisión entre lectura de respaldo y escritura de recuperación rechaza sin efecto',async t=>{
 const {db,make}=await sample(t),port=make(),h=await port.prepare(input),id=ref(h);
 await port.commit(h);
 let latest;
 const race=make(undefined,p=>({...p,conditionalRestore:async q=>{
  db.exec('BEGIN IMMEDIATE');
  db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/ventas/foreign',JSON.stringify({clienteKey:'other',total:17}));
  await publish(db);db.exec('COMMIT');
  latest=state(db);return p.conditionalRestore(q);
 }}));
 await a.rejects(race.restore(id),review);
 a.deepEqual(state(db),latest);
});
test('Dos conexiones, mismo respaldo, un solo comprobante y ninguna reposición repetida',async t=>{
 const {db,make}=await sample(t),port=make(),h=await port.prepare(input),id=ref(h),prior=business(db);
 await port.commit(h);
 const calls=await Promise.allSettled([make().restore(id),make().restore(id)]);
 a.ok(calls.some(x=>x.value?.restored));
 for(const out of calls)if(out.status==='rejected')a.equal(out.reason.code,review.code);
 a.equal(state(db)[5].length,1);
 a.deepEqual(business(db),prior);
});
test('Revocación mientras se repone y comprobante ajeno impiden declarar éxito',async t=>{
 const {db,make,live}=await sample(t),port=make(),h=await port.prepare(input),id=ref(h);
 await port.commit(h);
 const before=state(db);
 const p=make(mark=>{if(mark==='staged')live.actor.permissionRevision++;});
 await a.rejects(p.restore(id),review);
 a.deepEqual(await p.resolveRestore(id),{status:'review'});
 a.deepEqual(state(db),before);
 live.actor={...actor};live.epoch++;
 a.deepEqual(await p.resolveRestore(id),{status:'review'});
 a.equal((await make().restore(id)).restored,true);
 db.exec("DROP TRIGGER lock_restore_receipts_UPDATE; UPDATE restore_receipts SET body=json_set(body,'$.count',19)");
 const after=state(db);
 a.deepEqual(await make().resolveRestore(id),{status:'review'});
 await a.rejects(make().restore(id),review);
 a.deepEqual(state(db),after);
});
test('Después de una revocación el contrato anterior no revive con la misma identidad',async t=>{
 const {db,make,live}=await sample(t),port=make(),h=await port.prepare(input);
 const before=state(db);
 live.actor.canDeleteClient=false;
 await a.rejects(port.commit(h),review);
 live.actor.canDeleteClient=true;
 await a.rejects(port.commit(h),review);
 a.deepEqual(state(db),before);
});
test('El proveedor no puede responder por otra operación ni mezclar una recuperación anterior',async t=>{
 const {make,db}=await sample(t),p=make(),h=await p.prepare(input),id=ref(h);
 await p.commit(h);
 await p.restore(id);
 const before=state(db);
 for(const change of [e=>e.marker.count++,e=>e.marker.operationId='wrong',e=>e.marker.sealHash='0'.repeat(64),e=>e.request.witness.revision++,
  e=>e.receipt.sealHash='0'.repeat(64),e=>e.request.uid='other']){
  const reader=make(undefined,provider=>({...provider,readRestore(q){
   const entry=provider.readRestore(q);change(entry);return entry;
  }}));
  a.deepEqual(await reader.resolveRestore(id),{status:'review'});
  await a.rejects(reader.restore(id),review);
 }
 a.deepEqual(state(db),before);
});
test('No se admite dinero incierto en la operación reversible',async t=>{
 const {db}=await sample(t);
 for(const [target,change] of [['pagos',{monto:0.001}],['pagos',{moneda:'USD'}],['ventas',{total:0.009}],
  ['ventas',{moneda:'USD'}],['pagos',null],['ventas',null]]){
  const cut=snapshot(db),row=Object.values(cut.snapshot.originals['sisventas/'+target])[0];
  if(change)Object.assign(row,change);else delete row[target==='pagos'?'monto':'total'];
  a.throws(()=>Plan.prepare({...input,...cut}),review);
 }
});
test('Una sola cobertura obligatoria para la vista y la baja, incluye comprobantes externos',async t=>{
 const {db}=await sample(t),view=require('../cotizador/client-dependencies-preview-v4');
 const root='sisventas/comprobantesVenta';
 a.deepEqual(view.roots,Plan.roots);
 a.equal(new Set(Plan.roots).size,Plan.roots.length);
 const partial=snapshot(db);delete partial.snapshot.originals[root];
 a.throws(()=>Plan.prepare({...input,...partial}),{...review,reason:'coverage'});
 a.deepEqual(view.preview({...input,...partial}).blocks,['coverage']);
});
test('Un presupuesto con ID visible usado por otra venta nunca queda huérfano',async t=>{
 const {db}=await sample(t);
 for(const field of ['presupuestoId','pptoOrigen','presupuestoOrigen','pptoId']){
  const cut=snapshot(db),rows=cut.snapshot.originals;
  rows['sisventas/presupuestos'].b.id='PP-011';
  rows['sisventas/ventas'].t={clienteKey:'other',total:102,[field]:'#pp-011'};
  const before=structuredClone(cut);
  a.throws(()=>Plan.prepare({...input,...cut}),review);
  a.deepEqual(cut,before);
 }
});
test('Comprobante de venta inverso exige revisión antes de reservar',async t=>{
 const {db,make}=await sample(t);
 db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/comprobantesVenta/doc',JSON.stringify({ventaFbKey:'v',cae:'fixture'}));
 const before=state(db);
 await a.rejects(make().prepare(input),{...review,reason:'external:sisventas/comprobantesVenta'});
 a.deepEqual(state(db),before);
});
test('Baja y recuperación no invocan dos veces al proveedor ni aceptan cambiarlo tras preparar',async t=>{
 const {make,db}=await sample(t);
 let transport,swaps=0,restores=0;
 const api=make(undefined,p=>transport={...p,conditionalRestore(q){restores++;return p.conditionalRestore(q);}});
 const h=await api.prepare(input),id=ref(h),old=business(db);
 transport.conditionalCommit=()=>{swaps++;throw Error('port changed');};
 const deleted=await api.commit(h);
 a.equal(deleted.committed,true);a.equal(swaps,0);
 const results=await Promise.allSettled([api.restore(id),api.restore(id)]);
 a.equal(restores,1);a.ok(results.some(r=>r.value?.restored));
 a.deepEqual(business(db),old);
 a.equal((await api.resolveRestore(id)).restored,true);
});
test('La referencia de recuperación no acepta valores mutables o campos ocultos',async t=>{
 const {make,db}=await sample(t),api=make(),h=await api.prepare(input),id=ref(h);
 await api.commit(h);
 const before=state(db);
 for(const data of [{get operationId(){return h.operationId;},...input},
  Object.defineProperty({...id},'rows',{value:[]}),{...id,[Symbol()]:true}]){
  await a.rejects(api.restore(data),review);
  a.deepEqual(await api.resolveRestore(data),{status:'review'});
 }
 a.deepEqual(state(db),before);
});
test('Dos conexiones no reemplazan por ID, fila o ranura ninguna prueba durable',async t=>{
 const {make,db,open}=await sample(t),api=make(),h=await api.prepare(input),id=ref(h);
 await api.commit(h);await api.restore(id);
 const second=open(),before=state(db);
 for(const table of ['requests','receipts','delete_backups','restore_receipts']){
  for(const sql of ['UPDATE '+table+' SET id=id','DELETE FROM '+table,'INSERT OR REPLACE INTO '+table+' SELECT * FROM '+table]){
   a.throws(()=>second.exec(sql),/immutable/);
  }
 }
 a.throws(()=>second.exec("INSERT OR REPLACE INTO requests SELECT 'other',body FROM requests"),/immutable/);
 a.throws(()=>second.exec("INSERT OR REPLACE INTO requests(rowid,id,body) SELECT rowid,'other',json_set(body,'$.clientKey','another') FROM requests"),/immutable/);
 a.deepEqual(state(db),before);
});
test('Dos llamadas simultáneas de recuperación sobre la misma instancia despachan una sola vez',async t=>{
 const {make}=await sample(t);
 let calls=0;
 const api=make(undefined,p=>({...p,conditionalRestore(q){calls++;return p.conditionalRestore(q);}}));
 const h=await api.prepare(input),id=ref(h);await api.commit(h);
 const results=await Promise.allSettled([api.restore(id),api.restore(id)]);
 a.ok(results.some(r=>r.value?.restored));a.equal(calls,1);
});
test('La baja y recuperación coordinan el historial con páginas, cuenta e índices',async t=>{
 const {db,make}=await sample(t),root=require('../cotizador/client-history-model').ROOT;
 db.exec('BEGIN IMMEDIATE');
 db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/ventas/foreign',JSON.stringify({clienteKey:'other',total:42}));
 db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/pagos/foreignPayment',JSON.stringify({ventaKey:'foreign',monto:12}));
 await publish(db);db.exec('COMMIT');
 const prior=business(db),before=image(db);
 const source=key=>root+'/sources/'+key;
 const keys=['ventas/v','pagos/p','ordenes_trabajo/ot','presupuestos/b'];
 for(const key of keys)a.equal(before[source(key)].row.identity.sourceKey,'old');
 const port=make(),h=await port.prepare(input);
 await port.commit(h);
 const next=image(db);
 a.equal(next[root+'/state'].records,2);
 for(const key of keys)a.equal(next[source(key)],undefined);
 a.equal(next[source('ventas/foreign')].row.balanceCents,3000);
 a.equal(next[source('pagos/foreignPayment')].row.saleKey,'foreign');
 a.equal(next[source('pagos/foreignPayment')].row.identity.sourceKey,'other');
 a.equal((await make().restore(ref(h))).restored,true);
 a.deepEqual(business(db),prior);
});
test('Una proyección de historial incompleta impide reservar efectos comerciales',async t=>{
 const {db,make}=await sample(t),root=require('../cotizador/client-history-model').ROOT;
 const key=root+'/sources/ordenes_trabajo/ot';
 a.equal(db.prepare('DELETE FROM derived WHERE path=?').run(key).changes,1);
 const port=make(),h=await port.prepare(input),prior=business(db);
 await a.rejects(port.commit(h),review);
 a.deepEqual(business(db),prior);
 a.equal(state(db)[4].length,0);
});
test('Si desaparece la protección de un respaldo no se publica ni se restaura',async t=>{
 const {db,make}=await sample(t),api=make(),h=await api.prepare(input);
 db.exec('DROP TRIGGER lock_delete_backups_UPDATE');
 const prior=business(db);
 await a.rejects(api.commit(h),review);
 a.deepEqual(business(db),prior);
 a.deepEqual(state(db).slice(3,6),[[],[],[]]);
});
test('Una protección perdida entre baja y recuperación exige revisión sin reponer nada',async t=>{
 const {db,make}=await sample(t),api=make(),h=await api.prepare(input);
 await api.commit(h);
 db.exec('DROP TRIGGER lock_restore_receipts_UPDATE');
 const prior=state(db);
 await a.rejects(make().restore(ref(h)),review);
 a.deepEqual(state(db),prior);
});
test('La vista y el plan conservan el presupuesto mencionado por otra venta en cualquier sentido',async t=>{
 const {db}=await sample(t),view=require('../cotizador/client-dependencies-preview-v4');
 for(const [budget,sale] of [
  [{id:'PP-011'},{pptoOrigen:'#pp-011'}],[{numero:'PP-011'},{presupuestoId:'pp-011'}],
  [{nro:'PP-011'},{presupuestoOrigen:'PP-011'}],[{},{pptoFbKey:'b'}],[{},{presupuestoFbKey:'b'}],
  [{ventaGeneradaId:'#v-otros'},{id:'V-OTROS'}]
 ]){
  const cut=snapshot(db),rows=cut.snapshot.originals;
  Object.assign(rows['sisventas/presupuestos'].b,budget);
  rows['sisventas/ventas'].t={clienteKey:'other',total:102,...sale};
  const before=structuredClone(cut),output=view.preview({...input,...cut});
  a.equal(output.docs.presupuestos,0);
  a.equal(output.shared.presupuestos,1);
  a.throws(()=>Plan.prepare({...input,...cut}),review);
  a.deepEqual(cut,before);
 }
});
test('Un enlace inverso de un presupuesto de terceros también veta la baja con ID no numérico',async t=>{
 const {db}=await sample(t),cut=snapshot(db),rows=cut.snapshot.originals;
 rows['sisventas/ventas'].v.id='V-NORTE';
 rows['sisventas/presupuestos'].z={clienteKey:'other',ventaGeneradaId:'#v-norte'};
 a.throws(()=>Plan.prepare({...input,...cut}),review);
 const output=require('../cotizador/client-dependencies-preview-v4').preview({...input,...cut});
 a.equal(output.shared.presupuestos,1);a.equal(output.docs.presupuestos,1);
});
test('Una cabecera inversa sin identificador en el pago no se presenta como grupo verificado',async t=>{
 const {db}=await sample(t),cut=snapshot(db),rows=cut.snapshot.originals;
 rows['sisventas/cobros_grupos'].g={pagoKeys:{p:true,ajeno:true},cantidadImputaciones:2,monto:33};
 const output=require('../cotizador/client-dependencies-preview-v4').preview({...input,...cut});
 a.equal(output.amountsVerified,false);a.equal(output.ambiguous.grupos,1);
 a.equal(output.groups,0);a.equal(output.summary.pagos.arsCents,2500);
});
test('Una clave de registro no representable no desaparece de la cobertura',async t=>{
 const {db,make}=await sample(t);
 db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/pagos/__proto__',JSON.stringify({ventaKey:'v',monto:25}));
 const prior=state(db);
 await a.rejects(make().prepare(input),review);
 a.deepEqual(state(db),prior);
});
