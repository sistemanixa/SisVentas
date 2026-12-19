'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const path=require('node:path'),os=require('node:os');
const {open}=require('../cotizador/local-admin-delete-sqlite-v4');
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
const {digest}=require('../cotizador/labor-guard');
function make(which='segunda'){
 const f=fixture(which),originals={...f.context.snapshot.originals,sv_labor_receipts:{},'sisventas/cobros_adjuntos':{},'sisventas/cobros_cuenta_adjuntos':{}};
 const actor={...f.context.actor,canDeleteSale:true,canDeleteOT:true};
 return {seed:{kind:'v4-fictional',originals},actor,target:f.context.target,row:k=>originals['sisventas/'+k],authority:()=>actor};
}
function sales(f){
 for(const [sale,client,total]of [['first','principal',100.15],['second','segunda',45.99],['other','otro',70]]){
  f.row('ventas')[sale]={id:'V-'+sale,clienteFbKey:client,total,fecha:'2026-12-10'};
  f.row('pagos')['payment_'+sale]={ventaFbKey:sale,monto:10.01,fecha:'2026-12-11'};
  f.row('ordenes_trabajo')['ot_'+sale]={id:'OT-'+sale,ventaFbKey:sale,clienteFbKey:client,tecnico:'Persona ficticia'};
 }
 f.row('inventario_operativo').product={general:2,reservado:4,consumido:3,enCompra:7};
}
function temp(t){
 const directory=mkdtempSync(path.join(os.tmpdir(),'v4-local-delete-'));

 return directory;
}
async function local(t,f,checkpoint){
 const directory=temp(t),options={directory,authority:f.authority,checkpoint};
 const db=await open({...options,seed:f.seed});
 t.after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
 return {db,directory,options};
}
for(const scope of ['principal','segunda','grupo'])test('baja, comprobación y restauración de '+scope,async t=>{
 const f=make(scope);sales(f);
 const {db}=await local(t,f);
 const before=db.inspect(),preview=await db.prepare(f.target);
 a.equal(preview.counts.ventas,scope==='grupo'?2:1);
 a.deepEqual(db.inspect(),before);
 const result=await db.confirm(preview);
 a.equal(result.status,'committed');a.deepEqual(db.resolve(preview.id),result);
 a.deepEqual(await db.confirm(preview),result);
 const after=db.inspect(),raw=after.raw,group=after.views.groups.grupo1;
 const remaining=scope==='principal'?'second':'first';
 a.deepEqual(Object.keys(raw['sisventas/ventas']).sort(),scope==='grupo'?['other']:[remaining,'other'].sort());
 a.deepEqual(after.views.stock,before.views.stock);
 a.deepEqual(raw['sisventas/pagos'].payment_other,f.row('pagos').payment_other);
 a.deepEqual(raw['sisventas/ordenes_trabajo'].ot_other,f.row('ordenes_trabajo').ot_other);
 if(scope==='grupo')a.equal(group,undefined);
 else{
  a.equal(group.primary,'principal');a.equal(group.addresses.length,1);
  a.equal(group.addresses[0].clientKey,scope==='principal'?'segunda':'principal');
 }
 if(scope==='principal'){
  a.equal(raw['sisventas/clientes'].principal.dir,undefined);
  a.equal(raw['sisventas/clientes_unificados_indice'].principal.sinDomicilio,true);
 }
 for(const id of scope==='grupo'?['first','second']:[scope==='principal'?'first':'second']){
  const k='ot_'+id;
  a.deepEqual(raw['sisventas/ordenes_trabajo'][k],{...f.row('ordenes_trabajo')[k],eliminado:true});
  a.equal(raw['sisventas/pagos']['payment_'+id],undefined);
 }
 const request={id:preview.id,receiptHash:result.receipt.hash};
 const restored=await db.restore(request);a.equal(restored.status,'restored');
 a.deepEqual(db.inspect().raw,before.raw);a.deepEqual(db.inspect().views,before.views);
 a.deepEqual(await db.restore(request),restored);a.deepEqual(await db.confirm(preview),restored);
});
test('baja de venta conserva la ficha y la custodia física original',async t=>{
 const f=make();sales(f);
 f.row('ordenes_trabajo').ot_second.materiales=[{productoKey:'product',entregada:4,instalada:2,enTecnico:2}];
 const {db}=await local(t,f);
 const review=await db.prepare({scope:'venta',saleKey:'second'});
 const ack=await db.confirm(review);
 a.deepEqual(ack.receipt.stock,[]);
 const raw=db.inspect().raw;
 a.deepEqual(raw['sisventas/clientes'],f.row('clientes'));
 a.deepEqual(raw['sisventas/ordenes_trabajo'].ot_second.materiales,f.row('ordenes_trabajo').ot_second.materiales);
 a.deepEqual(raw['sisventas/inventario_operativo'],f.row('inventario_operativo'));
});

async function delivered(amount,steps=[3]){
 const f=make(),delivery=await require('./helpers/sealed-sale-local.cjs').setup(amount,steps,true);
 for(const domain of ['ventas','pagos','ordenes_trabajo','inventario_operativo'])
  f.seed.originals['sisventas/'+domain]=delivery.get('sisventas/'+domain)||{};
 f.seed.originals.sv_labor_receipts=delivery.get('sv_labor_receipts')||{};
 f.row('clientes').c={id:'C-99',nombre:'Persona ficticia'};
 return f;
}
for(const general of [0,2,5])for(const steps of [[3],[1,2],[1,'undo',3]]){
 test('efecto neto con stock '+general+' y entregas '+steps.join('/'),async t=>{
  const f=await delivered(general,steps),{db}=await local(t,f);
  const review=await db.prepare({scope:'venta',saleKey:'s'},{reverseSales:['s']});
  const before=db.inspect().raw;
  const receipt=await db.confirm(review),after=db.inspect();
  a.equal(receipt.receipt.stock[0].general,Math.min(3,general));
  const inv=after.views.stock.p;
  a.equal(inv.general,general);a.equal(inv.reservado,5);a.equal(inv.enCompra,7);
  a.deepEqual(inv.asignaciones,{foreign:{reservado:5,consumido:0}});
  a.deepEqual(after.raw['sisventas/ventas'].foreign,before['sisventas/ventas'].foreign);
  a.deepEqual(after.raw['sisventas/pagos'].keep,before['sisventas/pagos'].keep);
  a.deepEqual(after.raw.sv_labor_receipts,before.sv_labor_receipts);
  a.deepEqual(await db.confirm(review),receipt);a.deepEqual(db.inspect(),after);
 });
}

for(const [reason,change]of Object.entries({
 'credencial compartida':f=>f.row('credenciales')['102'].exclusive=false,
 'ficha ajena':f=>f.row('ordenes_trabajo').ot_second.clienteFbKey='principal',
 'documento compartido':f=>f.row('comprobantesVenta').doc={ventas:{first:true,second:true}},
 'grupo de cobros':f=>f.row('cobros_grupos').group={pagos:['payment_second','payment_other']},
 'presupuesto compartido':f=>{
  f.row('presupuestos').p={id:'P-01',clienteFbKey:'segunda',total:45.99};
  f.row('ventas').first.presupuestoFbKey=f.row('ventas').second.presupuestoFbKey='p';
 },
 'original fiscal':f=>f.row('ventas').second.factura={cae:'FICTICIO'},
 'permiso venta':f=>f.actor.canDeleteSale=false,
 'permiso OT':f=>f.actor.canDeleteOT=false,
 'permiso cliente':f=>f.actor.canDeleteClient=false,
 'vínculo doble':f=>f.row('ventas').second.sedeFbKey='sede_principal',
 'dependencia financiera':f=>f.row('gastos').comision={tipoPagable:'comision',ventaFbKey:'second',monto:1}
})){
 test('rechazo íntegro ante '+reason,async t=>{
  const f=make();sales(f);change(f);
  const initial=digest(f.seed);
  const {db}=await local(t,f);
  await a.rejects(db.prepare(f.target));
  a.equal(digest(f.seed),initial);
  if(reason.startsWith('permiso')){
   a.throws(()=>db.inspect(),{reason:'inspection'});
   Object.assign(f.actor,{canDeleteClient:true,canDeleteSale:true,canDeleteOT:true});
  }
  a.deepEqual(db.inspect().raw,f.seed.originals);
 });
}
test('dos instancias no pueden aplicar dos bajas desde el mismo corte; no restaurar sobre un cambio posterior',async t=>{
 const f=make();sales(f);const {db,options}=await local(t,f),second=await open(options);
 try{
  const r1=await db.prepare(f.target),r2=await second.prepare({scope:'grupo',groupKey:'grupo1'});
  const result=await db.confirm(r1);
  a.equal((await second.confirm(r2)).status,'stale');
  a.deepEqual(second.resolve(r1.id),result);
  const updated=await second.prepare({scope:'grupo',groupKey:'grupo1'});
  await second.confirm(updated);
  const last=db.inspect();
  await a.rejects(db.restore({id:r1.id,receiptHash:result.receipt.hash}),{reason:'restore-stale'});
  a.deepEqual(db.inspect(),last);
 }finally{second.close();}
});
test('el mismo acuse se recupera aunque dos conexiones confirmen simultáneamente',async t=>{
 const f=make();sales(f);const {db,options}=await local(t,f),other=await open(options);
 try{
  const review=await db.prepare(f.target);
  const [one,two]=await Promise.all([db.confirm(review),other.confirm(review)]);
  a.deepEqual(one,two);
  a.equal(db.inspect().parent,one.receipt.sourceHash);
 }finally{other.close();}
});
test('doble revisión de identidad y permisos dentro de la decisión',async t=>{
 const f=make(),{db}=await local(t,f,stage=>{if(stage==='staged')f.actor.permissionRevision++;});
 const review=await db.prepare(f.target);
 await a.rejects(db.confirm({...review,reviewHash:'a'.repeat(64)}),{reason:'confirmation'});
 await a.rejects(db.confirm(review),{reason:'authority'});
 a.deepEqual(db.inspect().raw,f.seed.originals);
 await a.rejects(db.confirm(review),{reason:'authority'});
 f.actor.impersonating=true;
 a.throws(()=>db.resolve(review.id),{reason:'authority'});
});
test('la baja del domicilio principal conserva la cuenta del grupo, importes en centavos y venta ajena',async t=>{
 const f=make('principal');sales(f);const {db}=await local(t,f);
 const ledgers=()=>Object.entries(db.inspect().views.images).filter(([k])=>k.includes('/ledgers/all/'))
  .map(([,r])=>[r.meta.totalCents,r.meta.paidCents,r.meta.balanceCents]).sort();
 a.deepEqual(ledgers(),[[14614,2002,12612],[7000,1001,5999]]);
 await db.confirm(await db.prepare(f.target));
 a.deepEqual(ledgers(),[[4599,1001,3598],[7000,1001,5999]]);
});
test('sin manifiestos exhaustivos o con datos de credenciales la semilla se rechaza',async t=>{
 const f=make();delete f.seed.originals['sisventas/agenda'];
 const directory=temp(t);
 try{
  await a.rejects(open({...f,directory}),{reason:'coverage'});
  f.seed.originals['sisventas/agenda']={};f.row('credenciales')['102'].extra='ficticio';
  await a.rejects(open({...f,directory}),{reason:'manifest-only'});
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('una reversión sin evidencia íntegra nunca usa el total vendido como transferencia',async t=>{
 const f=await delivered(2);
 f.row('ordenes_trabajo').ot.deshacerEntrega.transfer=3;
 const {db}=await local(t,f);
 await a.rejects(db.prepare({scope:'venta',saleKey:'s'},{reverseSales:['s']}));
 a.deepEqual(db.inspect().raw,f.seed.originals);
});

for(const stage of ['backup-staged','backup','planned','staged','receipt','committed','restore-staged','restored']){
 test('interrupción de proceso y reapertura independiente: '+stage,async t=>{
  const f=await delivered(2),{db,options,directory}=await local(t,f);
  const before=db.inspect(),review=await db.prepare({scope:'venta',saleKey:'s'},{reverseSales:['s']});
  const restoring=stage.startsWith('restore');
  const prior=restoring?await db.confirm(review):null;
  db.close();
  const child=require('node:child_process').spawnSync(process.execPath,[
   require.resolve('./helpers/local-delete-crash-worker.cjs'),directory,stage,review.id,prior?.receipt.hash||review.reviewHash
  ],{windowsHide:true,encoding:'utf8'});
  a.equal(child.status,71,child.stderr);
  const reopened=await open(options);
  try{
   const pending=reopened.resolve(review.id);
   if(restoring){
    a.equal(pending.status,stage==='restored'?'restored':'committed');
    const restored=await reopened.restore({id:review.id,receiptHash:prior.receipt.hash});
    a.equal(restored.status,'restored');
    a.deepEqual(reopened.inspect().raw,before.raw);
    a.deepEqual(reopened.inspect().views,before.views);
    a.deepEqual(await reopened.confirm(review),restored);
   }else{
    if(stage==='committed')a.equal(pending.status,'committed');
    else{a.equal(pending.status,'prepared');a.deepEqual(reopened.inspect(),before);}
    const ack=await reopened.confirm(review),after=reopened.inspect();
    a.equal(after.views.stock.p.general,2);
    a.equal(after.parent,before.hash);
    a.equal(ack.receipt.stock[0].general,2);
    a.deepEqual(await reopened.confirm(review),ack);
    a.deepEqual(reopened.inspect(),after);
   }
  }finally{reopened.close();}
 });
}

test('mantiene el archivo que comparte otro pago, sin confundir claves entre colecciones',async t=>{
 const f=make();sales(f);
 f.row('pagos').payment_second.comprobanteRef='shared';
 f.row('pagos').payment_other.comprobanteAdjunto={refKey:'shared'};
 Object.assign(f.row('cobros_adjuntos'),{shared:{archivo:'compartido'},payment_second:{archivo:'individual'}});
 f.row('cobros_cuenta_adjuntos').payment_second={archivo:'ajeno'};
 const {db}=await local(t,f);
 const result=await db.confirm(await db.prepare(f.target)),raw=db.inspect().raw;
 a.equal(result.receipt.counts.cobros_adjuntos,1);
 a.deepEqual(raw['sisventas/cobros_adjuntos'],{shared:{archivo:'compartido'}});
 a.deepEqual(raw['sisventas/cobros_cuenta_adjuntos'],f.row('cobros_cuenta_adjuntos'));
});
test('un cobro de dos domicilios bloquea una baja parcial y admite el grupo completo',async t=>{
 const f=make('grupo');sales(f);
 const members={payment_first:true,payment_second:true};
 for(const k of Object.keys(members))Object.assign(f.row('pagos')[k],{grupoPago:'g',comprobanteRef:'ref'});
 f.row('cobros_grupos').g={grupoPago:'g',pagoKeys:members,monto:20.02,cantidadImputaciones:2,adjuntoKey:'ref'};
 f.row('cobros_adjuntos').ref={archivo:'ficticio'};
 const {db}=await local(t,f);
 await a.rejects(db.prepare({scope:'domicilio',groupKey:'grupo1',clientKey:'segunda'}),{reason:'shared-group'});
 a.deepEqual(db.inspect().raw,f.seed.originals);
 await db.confirm(await db.prepare(f.target));
 const raw=db.inspect().raw;
 a.deepEqual(raw['sisventas/cobros_grupos'],{});
 a.deepEqual(raw['sisventas/cobros_adjuntos'],{});
 a.deepEqual(raw['sisventas/pagos'],{payment_other:f.row('pagos').payment_other});
});
test('una sede sin domicilio sigue legible, nunca se promueve automáticamente a otra',async t=>{
 const f=make('principal'),{db}=await local(t,f);
 await db.confirm(await db.prepare(f.target));
 await db.confirm(await db.prepare({...f.target,clientKey:'segunda'}));
 a.deepEqual(db.inspect().views.groups.grupo1,{primary:'principal',name:'Ficha',addresses:[]});
 await a.rejects(db.prepare(f.target));
 await db.confirm(await db.prepare({scope:'grupo',groupKey:'grupo1'}));
 a.deepEqual(db.inspect().views.groups,{});
});
test('una referencia de otro ciclo detiene la venta antes de afectar pagos',async t=>{
 const f=make();sales(f);
 f.row('ventas').second.conversionId='cycle-a';
 f.row('pagos').payment_second.conversionId='cycle-b';
 const {db}=await local(t,f);
 await a.rejects(db.prepare(f.target),{reason:'sale-cycle'});
 a.deepEqual(db.inspect().raw,f.seed.originals);
});
test('una venta suelta no vuelve a convertir ni retira el presupuesto de origen',async t=>{
 const f=make();sales(f);
 f.row('presupuestos').b={id:'P-01',clienteFbKey:'segunda',total:45.99,estado:'convertido',ventaFbKey:'second'};
 f.row('ventas').second.presupuestoFbKey='b';
 const {db}=await local(t,f);
 await db.confirm(await db.prepare({scope:'venta',saleKey:'second'}));
 a.deepEqual(db.inspect().raw['sisventas/presupuestos'],f.row('presupuestos'));
});

test('la baja de una sede puede revertir sólo la entrega acreditada de su venta',async t=>{
 const f=await delivered(2,[1,2]);
 f.row('ventas').s.clienteFbKey='segunda';
 const {db}=await local(t,f);
 const old=db.inspect();
 const review=await db.prepare(f.target,{reverseSales:['s']});
 a.equal(review.stock[0].general,2);
 const result=await db.confirm(review),after=db.inspect();
 a.equal(after.raw['sisventas/clientes'].segunda,undefined);
 a.equal(after.raw['sisventas/ventas'].s,undefined);
 a.equal(after.views.stock.p.general,2);
 a.deepEqual(after.views.stock.p.asignaciones.foreign,old.views.stock.p.asignaciones.foreign);
 a.deepEqual(await db.confirm(review),result);
 a.deepEqual(db.inspect(),after);
 await db.restore({id:review.id,receiptHash:result.receipt.hash});
 a.deepEqual(db.inspect().raw,old.raw);
});
test('respaldo inconsistente nunca llega a publicar ni se sobrescribe con otro intento',async t=>{
 const f=make();
 const {db,directory}=await local(t,f);
 const before=db.inspect(),review=await db.prepare(f.target);
 // Un comprobante ajeno que ocupó el identificador antes del primer intento.
 const {DatabaseSync}=require('node:sqlite');
 const external=new DatabaseSync(path.join(directory,'backups','vault.sqlite'));
 try{
  external.prepare('INSERT INTO backups(id,body) VALUES(?,?)').run(review.id,'{}');
  a.throws(()=>external.exec("UPDATE backups SET body='{}'"),/append only/);
 }finally{external.close();}
 await a.rejects(db.confirm(review),{reason:'integrity'});
 a.deepEqual(db.inspect(),before);
 await a.rejects(db.confirm(review),{reason:'integrity'});
 a.deepEqual(db.inspect(),before);
});
test('el plan no borra un documento que usa una venta de otro grupo',async t=>{
 const f=make();sales(f);
 f.row('ventas').other.notaCredito={origen:'conciliacion_externa',comprobanteEmitidoFbKey:'nc'};
 f.row('ventas').second.notaCredito={origen:'conciliacion_externa',comprobanteEmitidoFbKey:'nc'};
 f.row('comprobantesVenta').nc={id:'NC-FICTICIA'};
 const {db}=await local(t,f);
 await a.rejects(db.prepare(f.target));
 a.deepEqual(db.inspect().raw,f.seed.originals);
});
for(const shape of ['lista','mapa'])test('baja con acuse perdido conserva documento de otra venta en '+shape,async t=>{
 const f=make();sales(f);
 const shared={comprobanteAdjunto:{refKey:'doc'},monto:10.01};
 f.row('ventas').other.pagos=shape==='lista'?[shared]:{old:shared};
 f.row('pagos').payment_second.comprobanteRef='doc';
 Object.assign(f.row('cobros_adjuntos'),{doc:{archivo:'compartido'},payment_second:{archivo:'propio'}});
 let lost=true;
 const {db,options}=await local(t,f,stage=>{if(stage==='committed'&&lost){lost=false;throw Error('acuse perdido');}});
 const before=db.inspect(),ticket=await db.prepare(f.target);
 await a.rejects(db.confirm(ticket),/acuse perdido/);
 const fresh=await open(options);
 try{
  const result=fresh.status(ticket);
  a.equal(result.status,'committed');
  a.deepEqual(await fresh.confirm(ticket),result);
  const raw=fresh.inspect().raw;
  a.deepEqual(raw['sisventas/cobros_adjuntos'],{doc:{archivo:'compartido'}});
  a.deepEqual(raw['sisventas/ventas'].other,f.row('ventas').other);
  a.equal(result.receipt.counts.cobros_adjuntos,1);
  const prior=f.actor.permissionRevision;
  f.actor.permissionRevision++;
  a.throws(()=>fresh.status(ticket));
  await a.rejects(fresh.confirm(ticket));
  f.actor.permissionRevision=prior;
  await fresh.restore({id:ticket.id,receiptHash:result.receipt.hash});
  a.deepEqual(fresh.inspect().raw,before.raw);
 }finally{fresh.close();}
});
for(const source of ['global','embebido'])test('un grupo histórico de otra venta impide la baja '+source,async t=>{
 const f=make();sales(f);
 f.row('pagos').payment_second.grupoPago='g';
 f.row('cobros_grupos').g={grupoPago:'g',pagoKeys:{payment_second:true},monto:10.01,cantidadImputaciones:1};
 if(source==='global')f.row('pagos').payment_other.pagoCuentaGrupo='g';
 else f.row('ventas').other.pagos=[{pagoCuentaGrupo:'g',monto:10.01}];
 const {db}=await local(t,f);
 await a.rejects(db.prepare(f.target),{reason:'shared-group'});
 a.deepEqual(db.inspect().raw,f.seed.originals);
});
test('dos bajas sucesivas conservan grupo, ancla, proyecciones y documento de un tercero',async t=>{
 const f=make();sales(f);
 for(const k of ['first','second','other'])f.row('pagos')['payment_'+k].comprobanteRef='comun';
 f.row('cobros_adjuntos').comun={archivo:'compartido'};
 const {db}=await local(t,f);
 const first={scope:'domicilio',groupKey:'grupo1',clientKey:'principal'};
 const stale=await db.prepare(f.target);
 const ticket=await db.prepare(first);
 const receipt=await db.confirm(ticket);
 a.equal(receipt.status,'committed');
 a.equal((await db.confirm(stale)).status,'stale');
 const middle=db.inspect();
 a.deepEqual(middle.raw['sisventas/cobros_adjuntos'],f.row('cobros_adjuntos'));
 a.equal(middle.views.groups.grupo1.addresses[0].clientKey,'segunda');
 const second=await db.prepare(f.target);
 const done=await db.confirm(second);
 a.deepEqual(await db.confirm(second),done);
 const end=db.inspect();
 a.deepEqual(end.raw['sisventas/cobros_adjuntos'],f.row('cobros_adjuntos'));
 a.deepEqual(end.raw['sisventas/pagos'],{payment_other:f.row('pagos').payment_other});
 a.deepEqual(end.raw['sisventas/clientes_unificados_indice'].principal,{clienteKey:'grupo1',sinDomicilio:true});
 a.equal(end.raw['sisventas/clientes_unificados_indice'].segunda,undefined);
 a.deepEqual(end.views.groups.grupo1,{primary:'principal',name:'Ficha',addresses:[]});
 a.deepEqual(end.views,await require('../cotizador/local-admin-delete-plan-v4').project(end.raw));
 await db.restore({id:second.id,receiptHash:done.receipt.hash});
 a.deepEqual(db.inspect().views,middle.views);
 a.deepEqual(db.inspect().raw,middle.raw);
});
function withPaymentHistory(f){
 const I=require('../cotizador/payment-membership-index');
 const H=require('../cotizador/sale-payment-history-projection');
 const sales=f.row('ventas'),payments=f.row('pagos'),index={};
 const {patch}=I.buildIndex(payments,{generation:'local-history',ready:true});
 for(const [p,v]of Object.entries(patch)){
  const parts=p.slice(I.INDEX_ROOT.length+1).split('/');
  let o=index;for(const k of parts.slice(0,-1))o=o[k]??={};
  o[parts.at(-1)]=v;
 }
 Object.assign(f.seed.originals,H.prepare({sales,payments,index}));
 return H.ROOT;
}
for(const which of ['grupo','principal','segunda','venta'])test('historial y comprobantes por alcance '+which,async t=>{
 const f=make(which==='venta'?'segunda':which);sales(f);
 for(const row of Object.values(f.row('pagos')))row.comprobanteRef='comun';
 f.row('cobros_adjuntos').comun={archivo:'compartido'};
 f.row('cobros_adjuntos').payment_second={archivo:'propio'};
 const path=withPaymentHistory(f);
 const {db,options}=await local(t,f,stage=>{if(stage==='committed')throw Error('sin acuse');});
 const before=db.inspect(),ticket=await db.prepare(which==='venta'?{scope:'venta',saleKey:'second'}:f.target);
 await a.rejects(db.confirm(ticket),/sin acuse/);
 const fresh=await open({...options,checkpoint:()=>{}});
 try{
  const result=fresh.status(ticket);
  a.equal(result.status,'committed');a.deepEqual(await fresh.confirm(ticket),result);
  const after=fresh.inspect(),history=after.raw[path];
  a.equal(history.coverage.ready,false);
  a.ok(result.receipt.paths.includes(path+'/coverage/ready'));
  const removed=which==='grupo'?['first','second']:[which==='principal'?'first':'second'];
  for(const id of ['first','second','other']){
   for(const branch of ['current','records']){
    if(removed.includes(id)){
     a.equal(history[branch][id],undefined);
     a.ok(result.receipt.paths.includes(path+'/'+branch+'/'+id));
    }else a.deepEqual(history[branch][id],before.raw[path][branch][id]);
   }
  }
  a.deepEqual(after.raw['sisventas/cobros_adjuntos'].comun,{archivo:'compartido'});
  a.equal(!!after.raw['sisventas/cobros_adjuntos'].payment_second,!removed.includes('second'));
  if(which==='grupo')a.equal(after.views.groups.grupo1,undefined);
  else a.equal(after.views.groups.grupo1.addresses.length,which==='venta'?2:1);
  await fresh.restore({id:ticket.id,receiptHash:result.receipt.hash});
  a.deepEqual(fresh.inspect().raw,before.raw);a.deepEqual(fresh.inspect().views,before.views);
 }finally{fresh.close();}
});
test('venta sin cobros globales invalida la generación y conserva registros de terceros',async t=>{
 const f=make();sales(f);delete f.row('pagos').payment_second;
 const path=withPaymentHistory(f),{db}=await local(t,f);
 await db.confirm(await db.prepare({scope:'venta',saleKey:'second'}));
 const history=db.inspect().raw[path];
 a.equal(history.current.second,undefined);
 a.equal(history.records.second,undefined);
 a.equal(history.coverage.ready,false);
 a.deepEqual(history.records.other,f.seed.originals[path].records.other);
 a.equal(history.coverage.saleCount,2);
});
test('la baja no admite una marca de vigencia inyectada ni modifica la fuente',()=>{
 const f=make();sales(f);
 const path=withPaymentHistory(f),Plan=require('../cotizador/local-admin-delete-plan-v4');
 const raw=f.seed.originals,old=structuredClone(raw);
 a.throws(()=>Plan.apply(raw,{'sisventas/ventas/second':null,[path+'/coverage/ready']:true}),{reason:'history-destination'});
 const next=Plan.apply(raw,{'sisventas/ventas/second':null});
 a.deepEqual(raw,old);
 a.equal(next[path].records.other,raw[path].records.other);
 a.equal(next[path].current.other,raw[path].current.other);
 a.equal(next[path].coverage.ready,false);
});
test('baja de sede sin venta registra el cambio de cobertura en el recibo',async t=>{
 const f=make(),path=withPaymentHistory(f),{db}=await local(t,f);
 const result=await db.confirm(await db.prepare(f.target));
 a.ok(result.receipt.paths.includes(path+'/coverage/ready'));
 a.equal(db.inspect().raw[path].coverage.ready,false);
});
