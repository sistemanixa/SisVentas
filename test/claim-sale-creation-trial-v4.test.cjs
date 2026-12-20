'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/claim-sale-creation-demo.cjs');
const {verifyCreation}=require('../cotizador/claim-sale-creation-trial-v4');
const {openTrial}=require('../cotizador/claim-sale-read-trial-v4');
const {digest}=require('../cotizador/labor-guard');
const deny={code:'SV_CLAIM_SALE_CREATE_REVIEW'};
const eventPath='sv_claim_sale_creation/v1/bySale/s';
const receiptPath='sv_labor_receipts/create-demo-01';
const expected={kind:'sale-created',actorUid:'u',saleKey:'s',saleId:'V1',claimKey:'r',claimId:'R1'};
test('alta directa · vínculo, autor, derivados y recibo en una única confirmación',async()=>{
 const f=await fixture(),original=structuredClone(f.command);
 const result=await f.open().create(f.command);
 a.deepEqual(f.command,original);
 a.equal(f.b.commits.length,1);
 const [patch]=f.b.commits,event=patch[eventPath],receipt=patch[receiptPath];
 a.equal(patch['sisventas/reclamos/r/ventaKey'],'s');
 a.equal(patch['sisventas/reclamos/r/ventaFbKey'],'s');
 a.equal(patch['sisventas/reclamos/r/ventaId'],'V1');
 a.equal(event.originalHash,digest(patch['sisventas/ventas/s']));
 a.equal(event.requestHash,receipt.digest);a.equal(receipt.actorUid,'u');
 a.equal(result.creationHash,digest(event));a.deepEqual(receipt.result,result);
 a.deepEqual(await f.verify(),expected);
 a.equal(f.state.sisventas.reclamos.r.creadorUid,'other');
 a.equal(f.state.sv_client_history.v1.sources.ventas.s.row.totalCents,10000);
 a.equal(f.state.sv_commercial_pages.v1.records.sales.s.ownerUid,'u');
 a.ok(f.state.sv_sale_financial_dependencies.v1.sales.s);
 a.equal(f.state.sv_sale_delete_relations.v1.coverage.ready,true);
 a.equal(Object.keys(patch).some(k=>/^sisventas\/(pagos|comisiones|ctaemp)\//.test(k)),false);
});
test('pérdida de acuse · reabrir sólo consulta y no vuelve a firmar',async()=>{
 const f=await fixture();
 f.hooks.after=()=>{throw Error('acuse perdido');};
 await a.rejects(f.open().create(f.command),/acuse perdido/);
 const before=structuredClone(f.state),second=f.open();
 const receipt=f.b.get(receiptPath);
 a.deepEqual(await second.recover(f.command),receipt.result);
 a.deepEqual(await second.create(f.command),receipt.result);
 await a.rejects(second.recover({...f.command,saleKey:'other'}),deny);
 a.equal(f.b.commits.length,1);a.deepEqual(f.state,before);
});
test('el alta no rellena autoría de una venta anterior ni de un recibo ausente',async()=>{
 const f=await fixture();
 await a.rejects(f.open().recover(f.command),deny);
 f.state.sisventas.ventas.s={id:'V1',creadorOriginalUid:'u',origen:'reclamo',reclamoKey:'r',reclamoId:'R1'};
 const before=structuredClone(f.state);
 await a.rejects(f.open().create(f.command),deny);
 a.equal(await f.verify(),null);
 a.equal(f.b.commits.length,0);a.deepEqual(f.state,before);
});
for(const [name,mutate] of [
 ['vínculo ajeno',f=>f.state.sisventas.reclamos.r.ventaFbKey='otra'],
 ['cliente',f=>f.state.sisventas.reclamos.r.clienteFbKey='c2'],
 ['revisión',f=>f.state.sv_permisos.admin.indiceRevision++],
 ['perfil',f=>f.state.sv_chat_roles.u.activo=false],
 ['sesión',f=>f.actor.session='otra'],
 ['revocación',f=>f.actor.claimWriteAuthorized=false],
 ['acceso',f=>f.state.sv_access_resets.u.required=true],
 ['venta concurrente',f=>f.state.sisventas.ventas.s={id:'otra'}]
])test('rechazo en la decisión final por cambio de '+name,async()=>{
 const f=await fixture();let called=false,live;
 f.hooks.before=()=>{called=true;mutate(f);live=structuredClone(f.state.sisventas);};
 await a.rejects(f.open().create(f.command),deny);
 a.equal(called,true);a.equal(f.b.commits.length,0);
 a.deepEqual(f.state.sisventas,live);
 a.equal(f.b.get(eventPath),null);a.equal(f.b.get(receiptPath),null);a.equal(f.b.get('sv_labor_guard'),null);
});
test('autor, acciones y condiciones del alta proceden del servidor',async()=>{
 for(const change of [
  f=>f.command.draft.creadorOriginalUid='u',f=>f.command.draft.empleadoUid='u',
  f=>f.command.draft.pagos=[],f=>f.command.draft.items[0].actorUid='u',
  f=>f.command.actorUid='u',f=>f.actor.uid='tech',f=>f.actor.impersonating=true,
  f=>f.state.sv_permisos.admin.acciones.ventas.crear=false,
  f=>f.state.sv_permisos.admin.indiceModulos.soporte=false,
  f=>f.actor.claimWriteAuthorized=false,f=>f.state.sisventas.reclamos.r.ventaId='V1'
 ]){
  const f=await fixture();change(f);
  await a.rejects(f.open().create(f.command),deny);a.equal(f.b.commits.length,0);
 }
});
test('evidencia de alta · dos puntos, fallo de lectura y contradicciones',async()=>{
 const f=await fixture();await f.open().create(f.command);
 const sale=f.b.get('sisventas/ventas/s'),claim=f.b.get('sisventas/reclamos/r');
 const paths=[];
 const query={saleKey:'s',claimKey:'r',context:f.actor,sale,claim,readPoint:path=>{paths.push(path);return f.b.get(path);}};
 a.deepEqual(await verifyCreation(query),expected);a.deepEqual(paths,[eventPath,receiptPath]);
 await a.rejects(verifyCreation({...query,readPoint:async()=>{throw Error('sin corte');}}),/sin corte/);
 for(const change of [
  o=>o.sale._svClaimSaleCreationId='otro-ciclo',o=>o.claim.ventaId='V2',o=>o.sale.reclamoKey='otro',
  o=>delete o.claim.ventaKey,o=>o.sale.presupuestoFbKey='p',o=>o.sale.conversionId='nuevo',
  o=>o.context.base='otro',o=>o.event.creation.actorUid='tech',o=>o.event.originalHash='0'.repeat(64),
  o=>o.receipt.actorUid='tech',o=>o.receipt.result.committed=false,o=>o.receipt.digest='0'.repeat(64),
  o=>o.receipt=null,o=>o.event=null
 ]){
  const x=structuredClone({sale,claim,context:f.actor,event:f.b.get(eventPath),receipt:f.b.get(receiptPath)});
  change(x);
  a.equal(await verifyCreation({...query,...x,readPoint:p=>p===eventPath?x.event:p===receiptPath?x.receipt:null}),null);
 }
});
test('el autor acreditado mantiene la lectura tras reasignación sin ser admin ni responsable',async()=>{
 const f=await fixture();await f.open().create(f.command);
 const current=()=>({uid:'u',role:'vendedor',base:'demo',session:'two',access:1,revision:2,saleRevision:2,claimRevision:2});
 const claim={...f.b.get('sisventas/reclamos/r'),fbKey:'r'};
 const sale={...f.b.get('sisventas/ventas/s'),fbKey:'s',responsableUid:'b'};
 const summary={...f.state.sv_commercial_pages.v1.records.sales.s,ownerUid:'b'};
 const readCut=async q=>({context:q.context,claimAuthorized:true,profile:{activo:true,rol:'vendedor'},
  permissions:{indiceVersion:2,indiceRevision:2,indiceModulos:{detalle:true,venta:true}},reset:{required:false,version:1},
  claim,sale,summary,creation:await verifyCreation({...q,claim,sale,readPoint:f.b.get})});
 const api=openTrial({kind:'v4-fictional',current,readCut});
 const query={action:'claim.sale.read',saleKey:'s',claimKey:'r'};
 a.equal((await api.read(query)).totalCents,10000);
 sale.creadorOriginalUid='tech';
 await a.rejects(api.read(query),{code:'SV_CLAIM_SALE_DENIED'});
});
for(const numero of [undefined,'R-num'])test('reclamo sin id · alta y consulta por '+(numero||'clave canónica'),async()=>{
 const f=await fixture({sinId:true,numero}),original=f.state.sisventas.reclamos.r;

 const before=structuredClone(original);
 f.command.claimHash=digest(original);
 const saved=await f.open().create(f.command);
 a.deepEqual(await f.open().recover(f.command),saved);
 const claim=f.b.get('sisventas/reclamos/r'),sale=f.b.get('sisventas/ventas/s'),id=numero||'r';
 a.deepEqual(claim,{...before,ventaKey:'s',ventaFbKey:'s',ventaId:'V1'});
 a.equal(sale.reclamoId,id);
 a.deepEqual(await f.verify(),{...expected,claimId:id});
 const current=()=>({uid:'u',role:'vendedor',base:'demo',session:'other',access:1,revision:2,saleRevision:2,claimRevision:2});
 const api=openTrial({kind:'v4-fictional',current,readCut:async q=>({
  context:q.context,claimAuthorized:true,profile:{activo:true,rol:'vendedor'},reset:{required:false,version:1},
  permissions:{indiceVersion:2,indiceRevision:2,indiceModulos:{venta:true,detalle:true}},
  sale:{...sale,fbKey:'s',responsableUid:'b'},claim:{...claim,fbKey:'r'},
  summary:{...f.state.sv_commercial_pages.v1.records.sales.s,ownerUid:'b'},creation:await f.verify()
 })});
 a.equal((await api.read({action:'claim.sale.read',claimKey:'r',saleKey:'s'})).claimId,id);
 for(const overrides of [{sale:{...sale,reclamoId:'otra'}},{claim:{...claim,id:''}},
  {claim:{...claim,numero:'distinto'}},{claim:{...claim,fbKey:'otra'}},{claim:{...claim,reclamoId:'otro'}}])
  a.equal(await verifyCreation({saleKey:'s',claimKey:'r',context:f.actor,readPoint:f.b.get,sale,claim,...overrides}),null);
 a.equal(f.b.commits.length,1);a.equal(Object.hasOwn(f.state.sisventas.reclamos.r,'id'),false);
});
test('no usar la clave como sustituto de una referencia contradictoria en el alta',async()=>{
 for(const invalid of [{id:''},{numero:''},{reclamoKey:'otra'},{id:'R1',numero:'R2'}]){
  const f=await fixture({sinId:true}),claim=f.state.sisventas.reclamos.r;
  Object.assign(claim,invalid);f.command.claimHash=digest(claim);
  await a.rejects(f.open().create(f.command),deny);
  a.equal(f.b.commits.length,0);a.equal(f.b.get(receiptPath),null);
 }
});
